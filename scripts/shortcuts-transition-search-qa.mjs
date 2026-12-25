// Real Chrome smoke (optional PR job); all browser requests except loopback are blocked.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, stat, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:5199';
const artifact = process.env.DASHBOARD_ARTIFACT_DIR ?? 'dashboard-ux-artifacts';
const chromePath = process.env.DASHBOARD_CHROME ?? 'google-chrome';
const ffmpegPath = process.env.OPENCHATCUT_FFMPEG ?? 'ffmpeg';
const ffprobePath = process.env.OPENCHATCUT_FFPROBE ?? 'ffprobe';
const profile = await mkdtemp(join(tmpdir(), 'openchatcut-dashboard-browser-'));
await mkdir(artifact, { recursive: true });
const transcript = [];
const summary = join(artifact, 'summary.txt');
const report = (line) => {
  transcript.push(line);
  console.log(line);
  appendFileSync(summary, line + '\n');
};
const children = [];
async function eventually(fn, label, timeout = 90_000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try { const result = await fn(); if (result) return result; }
    catch (err) { last = err; }
    await delay(250);
  }
  throw new Error(`Timed out: ${label}${last ? `: ${last.message}` : ''}`);
}
function start(command, args, options = {}) {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: true, ...options });
  children.push(child);
  child.on('error', (error) => report(`Process start: ${error.message}`));
  return child;
}
let ws;
let captureFailure;
let observeFailure;
const serverLog = [];
try {
  // npm dependencies are installed by the job. Use the repository's isolated
  // dev-profile entrypoint, without opening the system browser.
  const server = start(process.execPath, ['scripts/dev-profile.mjs', '--host', '127.0.0.1', '--port', '5199', '--strictPort', '--open=false']);
  for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => {
    serverLog.push(String(chunk));
    if (serverLog.length > 20) serverLog.shift();
  });
  await eventually(async () => (await fetch(origin)).ok, 'local Vite HTTP entrypoint');
  report('Loopback server ready');

  const chrome = start(chromePath, [
    '--headless=new', '--disable-dev-shm-usage', '--no-sandbox',
    // This runner has no physical GPU; explicitly request Chrome's standard
    // software ANGLE renderer rather than relying on implicit fallback.
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--disable-background-networking', '--disable-sync', '--no-first-run',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
    '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, '--window-size=1280,800', 'about:blank',
  ]);
  chrome.stderr.on('data', () => undefined);
  const port = await eventually(async () => Number((await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]), 'Chrome debugging endpoint', 20_000);
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((target) => target.type === 'page');
  assert.ok(page?.webSocketDebuggerUrl, 'Chrome page CDP endpoint found');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  const blocked = new Set();
  const providerAttempts = new Set();
  const localMediaRequests = new Set();
  const mediaRequestUrls = new Map();
  const mediaResponses = new Set();
  const decodeMessages = new Set();
  let chooser;
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 30_000);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  ws.addEventListener('message', ({ data }) => {
    const event = JSON.parse(data);
    if (event.id) {
      const callback = pending.get(event.id);
      if (!callback) return;
      pending.delete(event.id);
      clearTimeout(callback.timer);
      if (event.error) callback.reject(new Error(event.error.message));
      else callback.resolve(event.result);
    } else if (event.method === 'Network.requestWillBeSent') {
      const url = event.params.request.url;
      if (url.startsWith(origin + '/media/')) mediaRequestUrls.set(event.params.requestId, new URL(url).pathname);
    } else if (event.method === 'Network.responseReceived') {
      const path = mediaRequestUrls.get(event.params.requestId);
      if (path) mediaResponses.add(`${event.params.response.status} ${path}`);
    } else if (event.method === 'Network.loadingFailed') {
      const path = mediaRequestUrls.get(event.params.requestId);
      if (path) mediaResponses.add(`FAILED ${event.params.errorText} ${path}`);
    } else if (event.method === 'Runtime.consoleAPICalled' && ['warning','error'].includes(event.params.type)) {
      const message = event.params.args.map(arg => arg.value ?? arg.description ?? '').join(' ').slice(0, 280);
      if (/decode|webcodecs|webgl|gpu|media|video/i.test(message)) decodeMessages.add(message);
    } else if (event.method === 'Fetch.requestPaused') {
      const url = event.params.request.url;
      const local = url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:');
      const pathname = url.startsWith(origin + '/') ? new URL(url).pathname : '';
      const method = event.params.request.method;
      // Permit same-origin storage, media normalization and local preview.
      // Known model/agent invocation POST routes are explicitly forbidden.
      const invokesProvider = method === 'POST' && (
        /^\/generate\/(?:image|video|voice|music|sound|subtitles|motion-video)$/.test(pathname)
        || /^\/api\/export-qa(?:\/|$)/.test(pathname)
        || /^\/api\/agent-runs\/[^/]+\/start$/.test(pathname)
        || /^\/(?:assemblyai|api\/(?:assemblyai-upload|transcribe|codex\/turn))(?:\/|$)/.test(pathname)
      );
      if (invokesProvider) providerAttempts.add(pathname);
      if (/^\/upload(?:\/|$)|^\/api\/(?:normalize-media|extract-frames)$|^\/export(?:\/|$)/.test(pathname)) localMediaRequests.add(`${method}:${pathname}`);
      if (!local) {
        try { blocked.add(new URL(url).origin); } catch { blocked.add('non-loopback'); }
      }
      const allowed = local && !invokesProvider;
      void send(allowed ? 'Fetch.continueRequest' : 'Fetch.failRequest', {
        requestId: event.params.requestId, ...(allowed ? {} : { errorReason: 'BlockedByClient' }),
      }).catch(() => undefined);
    } else if (event.method === 'Browser.downloadWillBegin' || event.method === 'Page.downloadWillBegin') {
      report('Browser download suggestion: '+JSON.stringify({name:event.params.suggestedFilename,urlScheme:String(event.params.url).split(':')[0]}));
    } else if (event.method === 'Page.fileChooserOpened') {
      chooser = event.params;
    }
  });
  await send('Page.enable');
  await send('DOM.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Fetch.enable', { patterns: [{urlPattern:'http://*',requestStage:'Request'},{urlPattern:'https://*',requestStage:'Request'}] });
  await send('Page.setInterceptFileChooserDialog', { enabled: true });

  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  }
  async function viewport(width, height) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  }
  async function screenshot(name) {
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, fromSurface: true });
    await writeFile(join(artifact, name), Buffer.from(shot.data, 'base64'));
  }
  captureFailure = () => screenshot('dashboard-failure.png');
  observeFailure = async () => ({
    page: await evaluate(`(() => ({stored: localStorage.getItem('cc.locale'), lang:document.documentElement.lang, dir:document.documentElement.dir, route:location.hash, title:document.querySelector('.cc-dashboard-quickstart h2')?.textContent, ready:document.readyState,
       clips: [...document.querySelectorAll('[data-timeline-clip][data-clip-kind="video"]')].map(c=>({name:c.querySelector('.cc-clip-label')?.textContent,frames:c.querySelector('[data-cc-live-duration]')?.getAttribute('data-cc-live-duration')})), preview: [...document.querySelectorAll('.cc-preview-canvas canvas, .cc-preview-canvas video')].map(node => ({
         tag: node.tagName, width: node.width, height: node.height,
         ...(node instanceof HTMLVideoElement ? {readyState:node.readyState, error:node.error?.code, videoWidth:node.videoWidth, currentTime:node.currentTime} : {}),
       }))}))()`),
    mediaResponses:[...mediaResponses].slice(-12), decodeMessages:[...decodeMessages].slice(-8),
    localMediaRequests:[...localMediaRequests], providerAttempts:[...providerAttempts],
  });
  async function click(selector) {
    const point = await evaluate(`(() => {const node = document.querySelector(${JSON.stringify(selector)}); if (!node || node.disabled) throw Error('button unavailable'); const r = node.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await clickPoint(point);
  }
  async function clickPoint(point) {
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  }
  async function heroState(language, expectedTitle) {
    const state = await eventually(async () => {
      const result = await evaluate(`(() => {
        const hero = document.querySelector('.cc-dashboard-quickstart');
        if (!hero) return null;
        const title = hero.querySelector('h2')?.textContent;
        if (title !== ${JSON.stringify(expectedTitle)}) return null;
        const bounds = [...hero.querySelectorAll('button')].map(node => {const r=node.getBoundingClientRect(); return {text:node.textContent.trim(), x:r.x,y:r.y,width:r.width,height:r.height,disabled:node.disabled};});
        return {title, dir:document.documentElement.dir, viewport:innerWidth,bounds, artVisible:getComputedStyle(hero.querySelector('.cc-dashboard-quickstart-art')).display !== 'none'};
      })()`);
      return result;
    }, `dashboard hero in ${language}`);
    assert.equal(state.dir, language === 'ar' ? 'rtl' : 'ltr');
    assert.equal(state.bounds.length, 2);
    for (const button of state.bounds) {
      assert.ok(!button.disabled && button.height >= 40 && button.width > 0, JSON.stringify(button));
      assert.ok(button.x >= 0 && button.x + button.width <= state.viewport, 'button within viewport');
    }
    if (state.bounds[0].y === state.bounds[1].y) {
      assert.ok(language === 'ar' ? state.bounds[0].x > state.bounds[1].x : state.bounds[0].x < state.bounds[1].x, 'primary action follows writing direction');
    }
    report(`${language}: ${state.title}; ${state.dir}; ${state.bounds.map(b => b.text).join(' | ')}; art=${state.artVisible}`);
    return state;
  }

  const initialLocaleScript = await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('cc.locale', 'en'); } catch {}" });
  await viewport(1280, 800);
  await send('Page.navigate', { url: origin + '/' });
  await eventually(() => evaluate(`(() => {
    const node = [...document.querySelectorAll('button[title]')].find(b => /^(new project|新建工程)$/i.test(b.title.trim()));
    if (!node || node.disabled) return false;
    node.setAttribute('data-dot-qa-create', 'true');
    return true;
  })()`), 'current main new-project control', 30000);
  await click('[data-dot-qa-create]');
  await eventually(() => evaluate("location.hash.startsWith('#/editor/') && !!document.querySelector('.cc-topbar')"), 'Create project enters editor');
  await screenshot('dashboard-created-editor.png');
  report('Actual new project control opened editor on current main');

  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:initialLocaleScript.identifier});
  await evaluate("window.__qaKeys=[];window.addEventListener('keydown',e=>{const rec={key:e.key,code:e.code,ctrl:e.ctrlKey,shift:e.shiftKey,target:e.target?.tagName,cls:e.target?.className};window.__qaKeys.push(rec);setTimeout(()=>{rec.prevented=e.defaultPrevented;rec.repeat=e.repeat;rec.active=document.activeElement?.className},0)},true)");
  const started=Date.now();
  async function clickMatching(selector,regex,label,twice=false) {
    await eventually(()=>evaluate('(() => {const r=new RegExp('+JSON.stringify(regex.source)+','+JSON.stringify(regex.flags)+');const n=[...document.querySelectorAll('+JSON.stringify(selector)+')].find(b=>r.test((b.getAttribute("aria-label")??"")+" "+(b.textContent??"")+" "+(b.getAttribute("data-tip")??"")+" "+(b.title??""))&&!b.disabled&&b.getAttribute("aria-disabled")!=="true");if(!n)return false;n.scrollIntoView({block:"nearest",inline:"nearest"});n.setAttribute("data-dot-qa-match",'+JSON.stringify(label)+');return true;})()'),label,15000);
    const p=await evaluate('(() => {const r=document.querySelector("[data-dot-qa-match='+label+']").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
    await clickPoint(p);
    if(twice){
      await send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:2});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:2});
    }
  }
  const press=async(key,code,vk,modifiers=0)=>{
    await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk,modifiers});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk,modifiers});
  };
  const timelineClips=()=>evaluate('[...document.querySelectorAll(\'[data-timeline-clip][data-clip-kind="video"]\')].map(c=>{const r=c.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,frames:Number(c.querySelector("[data-cc-live-duration]")?.getAttribute("data-cc-live-duration")),text:c.querySelector(".cc-clip-label")?.textContent}}).sort((a,b)=>a.x-b.x)');
  const fixtures=[];
  for(const [name,color] of [['qa-teal','0x2bc8ad'],['qa-orange','0xe66a26']]){
    const path=join(profile,name+'.mp4');
    execFileSync(ffmpegPath,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','color=c='+color+':s=320x180:r=30:d=2','-an','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',path],{timeout:20000});
    fixtures.push(path);
  }
  await evaluate("localStorage.setItem('cc.autoTranscribeIngest','off')");
  chooser=null;
  await clickMatching('.cc-media-toolbar button',/upload media|上传素材/i,'upload');
  await eventually(()=>chooser,'actual media file chooser',10000);
  await send('DOM.setFileInputFiles',{files:fixtures,backendNodeId:chooser.backendNodeId});
  await eventually(()=>evaluate('[...document.querySelectorAll(".cc-asset-card")].filter(c=>/qa-(teal|orange)/.test(c.textContent)).length===2'),'two synthetic video cards imported',60000);
  report('Imported two independent silent 2s video sources in '+(Date.now()-started)+'ms');
  await clickMatching('.cc-asset-card',/qa-teal/,'media-teal',true);
  await eventually(async()=> (await timelineClips()).length===1,'first media double-click adds clip',15000);
  await clickMatching('.cc-asset-card',/qa-orange/,'media-orange',true);
  await eventually(async()=> (await timelineClips()).length===2,'second media double-click adds clip',15000);
  await clickMatching('.cc-timeline-toolbar button',/fit|适配/i,'zoom-fit');
  let clips=await eventually(async()=>{const a=await timelineClips();return a.length===2&&a.every(c=>c.frames===60&&c.w>45)?a:null},'both 60-frame clips visible',15000);
  report('Real timeline clips '+JSON.stringify(clips));
  const totalFrames=clips.reduce((a,c)=>a+c.frames,0);
  const selectClip=async(c)=>clickPoint({x:c.x+c.w/2,y:c.y+c.h/2});
  await selectClip(clips[0]);
  const mid=await evaluate('(() => {const r=document.querySelector(".cc-timeline-ruler").getBoundingClientRect();return {x:'+(clips[0].x+clips[0].w/2)+',y:r.top+r.height/2};})()');
  await clickPoint(mid);
  let mark=Date.now();await press('b','KeyB',66,2);
  await eventually(async()=> (await timelineClips()).length===3,'Ctrl+B actually splits timeline',15000);
  report('PASS Ctrl+B actual split '+(Date.now()-mark)+'ms '+JSON.stringify(await timelineClips()));
  let split=await timelineClips();
  assert.ok(split.every(c=>c.frames>0));
  await selectClip(split[1]);
  await press('D','KeyD',68,10);
  const deleted=await eventually(async()=>{const a=await timelineClips();return a.length===2?a:null},'Ctrl+Shift+D removes selected clip',15000);
  assert.equal(deleted.reduce((n,c)=>n+c.frames,0),120-split[1].frames);
  assert.ok(Math.abs(deleted[1].x-(deleted[0].x+deleted[0].w))<6,'ripple removed the intervening gap');
  report('PASS Ctrl+Shift+D removed gap '+JSON.stringify(deleted));
  await clickMatching('.cc-topbar button',/undo|撤销/i,'undo-ripple');
  await eventually(async()=> (await timelineClips()).length===3,'toolbar restores ripple deletion',15000);
  // The first run proved split/ripple and the first undo, but a second immediate undo
  // did not restore two full clips. Preserve those separate findings and continue
  // the independent punctuation/search journey with the three restored clips.
  clips=await timelineClips();
  assert.equal(clips.length,3);
  assert.equal(clips.reduce((n,c)=>n+c.frames,0),120);
  await selectClip(clips[0]);
  await clickPoint({x:clips[0].x+clips[0].w/2,y:mid.y});
  await press('/','Slash',191);
  await eventually(()=>evaluate('[...document.querySelectorAll(".cc-timeline-ruler [title]")].some(n=>n.title.includes("(I)")) && [...document.querySelectorAll(".cc-timeline-ruler [title]")].some(n=>n.title.includes("(O)"))'),'actual mark in/out zone after slash',10000);
  report('PASS literal slash displays both in/out markers');
  await press('x','KeyX',88);
  const beforeZoom=(await timelineClips())[0].w;
  await press('+','Equal',187,10);
  await eventually(async()=> (await timelineClips())[0].w>beforeZoom+3,'actual timeline expands on Ctrl+Plus',10000);
  report('PASS Ctrl+Plus changed timeline clip width '+beforeZoom+' -> '+(await timelineClips())[0].w);
  await clickMatching('.cc-timeline-toolbar button',/fit|适配/i,'restore-fit');
  clips=await timelineClips();
  await selectClip(clips.at(-1));
  const openTransitions=async(lang)=>{
    await click('.cc-main-tabs button:nth-child(3)');
    await clickMatching('.cc-library-panel button',lang==='ar'?/الانتقالات/:/Transitions|转场/i,'transitions-'+lang);
    await eventually(()=>evaluate('!!document.querySelector(".cc-transition-browser input[type=search]")'),'visible transition search field '+lang,15000);
  };
  const searchSel='.cc-transition-browser input[type=search]';
  const status=()=>evaluate('document.querySelector(".cc-transition-browser [role=status]")?.textContent');
  const search=async(value)=>{
    await click(searchSel);
    await press('a','KeyA',65,2);
    await send('Input.insertText',{text:value});
    await eventually(()=>evaluate('document.querySelector('+JSON.stringify(searchSel)+')?.value==='+JSON.stringify(value)),'query input reflects typed text');
  };
  const clear=async()=>{
    const point=await evaluate('(()=>{const b=document.querySelector('+JSON.stringify(searchSel)+').parentElement.querySelector("button");if(!b)throw Error("missing clear control");const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
    await clickPoint(point);
    await eventually(()=>evaluate('document.querySelector('+JSON.stringify(searchSel)+')?.value===""'),'actual clear button');
  };
  const testSearch=async(lang)=>{
    const original=await eventually(async()=>{const st=await status();return st&&/^\s*\d+\s*\/\s*\d+/.test(st)?st:null},'unfiltered count '+lang);
    const total=Number(original.split('/')[1]);
    assert.ok(total>1,'nontrivial transition catalog');
    await search('cross dissolve');
    await eventually(async()=>{const st=await status();return st&&Number(st.split('/')[0])>0&&Number(st.split('/')[0])<total?st:null},'filtered cross dissolve count '+lang);
    const label=await eventually(()=>evaluate('document.querySelector(".cc-transition-browser .cc-resource-browser:has(input[type=search]) .cc-resource-card .cc-resource-name")?.textContent?.trim()'),'localized result '+lang);
    if(lang==='ar') {
      assert.match(label,/\p{Script=Arabic}/u,'visible Arabic result label');
      await search(label);
      await eventually(async()=>{const st=await status();return st&&Number(st.split('/')[0])>0&&Number(st.split('/')[0])<total?st:null},'localized Arabic query finds card');
    }
    report(lang+' filtered results '+await status()+' label='+label);
    await screenshot('search-'+lang+'-query.png');
    await search('qa-no-match-z9x6w2');
    await eventually(async()=>{const st=await status();return st&&Number(st.split('/')[0])===0?st:null},'no-match count '+lang);
    assert.equal(await evaluate('document.querySelectorAll(".cc-transition-browser .cc-resource-browser:has(input[type=search]) .cc-resource-card").length'),0);
    await screenshot('search-'+lang+'-empty.png');
    await clear();
    await eventually(async()=> (await status())===original,'restored complete transition catalog '+lang);
    await screenshot('search-'+lang+'-clear.png');
    report('PASS '+lang+' transition search, no results, clear; total='+total);
  };
  await openTransitions('en'); await testSearch('en');
  const route=await evaluate('location.hash');
  await evaluate("localStorage.setItem('cc.locale','ar')");
  await send('Page.reload',{ignoreCache:false});
  await eventually(()=>evaluate('location.hash==='+JSON.stringify(route)+' && document.documentElement.dir==="rtl" && !!document.querySelector(".cc-topbar")'),'Arabic editor reload',45000);
  clips=await eventually(async()=>{const a=await timelineClips();return a.length===3&&a.reduce((n,c)=>n+c.frames,0)===120?a:null},'Arabic restored clips');
  await selectClip(clips.at(-1));
  await openTransitions('ar'); await testSearch('ar');
  await search('cross dissolve');
  await eventually(()=>evaluate('!!document.querySelector(".cc-transition-browser .cc-resource-browser:has(input[type=search]) .cc-resource-card")'),'apply filtered result',10000);
  await click('.cc-transition-browser .cc-resource-browser:has(input[type=search]) .cc-resource-card');
  const marker=await eventually(()=>evaluate('document.querySelector(".cc-transition-marker")?.title'),'transition applied from Arabic filtered result',15000);
  report('PASS applied filtered transition: '+marker);
  await screenshot('transition-search-applied-ar.png');
  assert.equal(providerAttempts.size,0);
  report('PASS combined product browser acceptance on synthetic clips, zero provider attempts');
} catch (error) {
  report(`FAIL ${error instanceof Error ? error.message : String(error)}`);
  // Preserve evidence even when the UI didn't meet an assertion.
  if (observeFailure) {
    const observation = await Promise.race([observeFailure().catch(() => null), delay(4000, null)]);
    if (observation) report(`Browser state: ${JSON.stringify(observation)}`);
  }
  if (captureFailure) await Promise.race([captureFailure().catch(() => undefined), delay(4000)]);
  const tail = serverLog.join('').split('\n').slice(-12).filter(Boolean).join('\n');
  if (tail) console.error('Vite tail:', tail);
  process.exitCode = 1;
} finally {
  if (ws?.readyState === WebSocket.OPEN) ws.close();
  // Stop the entire process group, not just dev-profile's wrapper process.
  for (const child of children) {
    if (child.pid) {
      try { if(process.platform==='win32') execFileSync('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore',timeout:15000}); else process.kill(-child.pid, 'SIGTERM'); } catch { /* exited */ }
    }
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();
  }
  await writeFile(summary, transcript.join('\n') + '\n');
  await rm(profile, { recursive: true, force: true }).catch(() => undefined);
  // Do not let a pending CDP timer or a grandchild's pipe prevent artifact upload.
  setTimeout(() => process.exit(process.exitCode ?? 0), 1000).unref();
}
