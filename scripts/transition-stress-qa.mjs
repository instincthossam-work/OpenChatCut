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
  await delay(5000); report('Import settle control: waited 5000ms before edit');
  const selectClip=async(c)=>clickPoint({x:c.x+c.w/2,y:c.y+c.h/2});
  await selectClip(clips[0]);
  const mid=await evaluate('(() => {const r=document.querySelector(".cc-timeline-ruler").getBoundingClientRect();return {x:'+(clips[0].x+clips[0].w/2)+',y:r.top+r.height/2};})()');
  await clickPoint(mid);
  let mark=Date.now();await press('c','KeyC',67);
  await eventually(async()=> (await timelineClips()).length===3,'C keyboard split actual timeline',15000);
  report('C split latency '+(Date.now()-mark)+'ms');
  mark=Date.now();await press('z','KeyZ',90,2);
  await eventually(async()=> (await timelineClips()).length===2,'Control-Z restores two clips',15000);
  report('Ctrl-Z latency '+(Date.now()-mark)+'ms');
  mark=Date.now();await press('Z','KeyZ',90,10);
  await eventually(async()=> (await timelineClips()).length===3,'Ctrl-Shift-Z restores split',15000);
  report('Ctrl-Shift-Z latency '+(Date.now()-mark)+'ms');
  await delay(900);
  report('Timeline immediately after redo '+JSON.stringify(await timelineClips()));
  await press('z','KeyZ',90,2);
  await delay(900);
  report('Timeline after second Ctrl-Z '+JSON.stringify(await timelineClips()));
  report('Actual key events '+JSON.stringify(await evaluate('window.__qaKeys')));
  if((await timelineClips()).length!==2){
    report('Keyboard undo after redo did not restore 2 clips; re-focus timeline and retry');
    const a=await timelineClips(); await selectClip(a[0]); await delay(200); await press('z','KeyZ',90,2); await delay(700);
    report('After explicit timeline focus and Ctrl-Z '+JSON.stringify(await timelineClips()));
    report('Final keyboard receipt '+JSON.stringify(await evaluate('window.__qaKeys')));
  }
  if((await timelineClips()).length!==2){
    report('Keyboard still did not restore 2 clips; actual toolbar independent path');
    await clickMatching('.cc-topbar button',/undo|撤销/i,'toolbar-undo');
  }
  clips=await eventually(async()=>{const a=await timelineClips();return a.length===2&&a.every(c=>c.frames===60)?a:null},'restored exact two full clips',15000);
  await selectClip(clips[1]);
  await click('.cc-main-tabs button:nth-child(3)');
  await clickMatching('.cc-library-panel button',/Transitions|转场/i,'transitions');
  await clickMatching('.cc-transition-browser .cc-resource-card',/cross.{0,2}dissolve|叠化转场/i,'cross-dissolve');
  const marker=await eventually(()=>evaluate('document.querySelector(".cc-transition-marker")?.title'),'transition applied on adjacent same-track clips',15000);
  report('Applied transition: '+marker);
  await screenshot('transition-applied.png');
  await click('.cc-main-tabs button:nth-child(1)');
  clips=await timelineClips();
  const cut=clips[1].x;
  const ruler=await evaluate('(() => {const r=document.querySelector(".cc-timeline-ruler").getBoundingClientRect();return {y:r.top+r.height/2}})()');
  const seekSamples=[];
  for(let i=0;i<24;i++){
    const t=Date.now(); await clickPoint({x:Math.max(clips[0].x+2,Math.min(clips[1].x+clips[1].w-2,cut+(i%2?-1:1)*(3+i*2))),y:ruler.y});
    seekSamples.push(Date.now()-t);
  }
  report('24 real seek dispatches: median '+seekSamples.slice().sort((a,b)=>a-b)[12]+'ms (input dispatch only, not rendered-frame latency), max '+Math.max(...seekSamples)+'ms');
  await clickPoint({x:cut,y:ruler.y});
  await delay(800);await screenshot('transition-midpoint.png');
  const route=await evaluate('location.hash');
  const downloadDir=join(profile,'exports');await mkdir(downloadDir,{recursive:true});
  await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir,eventsEnabled:true});
  await eventually(()=>evaluate("(()=>{const b=[...document.querySelectorAll('.cc-topbar button')].find(b=>b.textContent.trim()==='Export');if(!b||b.disabled)return false;b.setAttribute('data-dot-qa-export','true');return true})()"),'exact Export button',15000);
  report('Actual Export control '+await evaluate("document.querySelector('[data-dot-qa-export]').outerHTML.slice(0,300)"));
  await click('[data-dot-qa-export]');
  await eventually(()=>evaluate('!!document.querySelector(".cc-export-panel .cc-export-cta:not(:disabled)")'),'actual export dialog',20000);
  const checkbox=await evaluate('document.querySelector(".cc-export-qa-toggle input")?.checked');
  if(checkbox===true)await click('.cc-export-qa-toggle input');
  assert.equal(await evaluate('document.querySelector(".cc-export-qa-toggle input")?.checked'),false,'Auto QA disabled');
  mark=Date.now();await click('.cc-export-cta');
  const file=await eventually(async()=>{const names=(await readdir(downloadDir)).filter(n=>n.toLowerCase().endsWith('.mp4'));if(names.length!==1)return null;const path=join(downloadDir,names[0]);try{const info=JSON.parse(execFileSync(ffprobePath,['-v','error','-show_entries','stream=codec_type,codec_name,width,height,r_frame_rate,duration:format=duration,size','-of','json',path],{timeout:5000,encoding:'utf8'}));return {path,info};}catch{return null;}},'real exported MP4 file parsed',120000);
  report('Actual MP4 export completed in '+(Date.now()-mark)+'ms: '+JSON.stringify(file.info));
  const video=file.info.streams.find(s=>s.codec_type==='video');
  assert.equal(video.codec_name,'h264');assert.ok(Math.abs(Number(file.info.format.duration)-totalFrames/30)<0.12,'duration retained');
  assert.equal(file.info.streams.filter(s=>s.codec_type==='audio').length,0);
  const rgb=(t)=>Array.from(execFileSync(ffmpegPath,['-hide_banner','-loglevel','error','-ss',String(t),'-i',file.path,'-vf','scale=1:1,format=rgb24','-frames:v','1','-f','rawvideo','pipe:1'],{timeout:15000}));
  const samples=[.5,1.7,1.9,2,2.1,2.3,3.5].map(t=>({t,rgb:rgb(t)}));report('Transition exported frame samples '+JSON.stringify(samples));
  assert.ok(samples[0].rgb[0]<100&&samples[0].rgb[1]>130&&samples[0].rgb[2]>100,'first video teal');
  assert.ok(samples.at(-1).rgb[0]>140&&samples.at(-1).rgb[2]<90,'last video orange');
  assert.ok(samples.slice(2,5).some(x=>x.rgb[0]>75&&x.rgb[0]<195&&x.rgb[1]>95&&x.rgb[2]>65&&x.rgb[2]<160),'cross-dissolve framed real intermediate blended colors');
  for(const t of [.5,2,3.5])execFileSync(ffmpegPath,['-hide_banner','-loglevel','error','-y','-ss',String(t),'-i',file.path,'-frames:v','1',join(artifact,'export-'+t+'.png')],{timeout:15000});
  await eventually(()=>evaluate('!!document.querySelector(".cc-export-progress.completed") || document.querySelector(".cc-export-cta")?.textContent?.trim()==="Done"'),'completed export UI',30000);
  await click('.cc-export-close');await delay(1200);
  const beforeReload=await evaluate('performance.timeOrigin');
  await send('Page.reload',{ignoreCache:false});
  await eventually(()=>evaluate('performance.timeOrigin!=='+JSON.stringify(beforeReload)+' && location.hash==='+JSON.stringify(route)+' && !!document.querySelector(".cc-transition-marker")'),'same project and transition after actual page reload',45000);
  await eventually(async()=>{const a=await timelineClips();return a.length===2&&a.every(c=>c.frames===60)?a:null},'two saved 60-frame clips loaded after actual reload',45000);
  await screenshot('transition-reopened.png');
  assert.equal(providerAttempts.size,0);
  report('PASS baseline two sources, keyboard split/undo/redo (second undo noted separately), dissolve, actual blended MP4 frame and saved transition after reload. Provider attempts '+providerAttempts.size+'; media warnings '+JSON.stringify([...decodeMessages]));
  // bounded extra workload on same isolated fixture: 12 clips / 24s, vertical, four transitions.
  await click('.cc-main-tabs button:nth-child(1)');
  const addStart=Date.now(), addTimes=[];
  for(let i=2;i<12;i++){
    const t=Date.now(), name=i%2===0?'qa-teal':'qa-orange';
    await clickMatching('.cc-asset-card',new RegExp(name),'stress-add-'+i,true);
    await clickMatching('.cc-timeline-toolbar button',/fit|适配/i,'stress-fit-'+i);
    await delay(200);
    report('Stress after adding '+name+' '+JSON.stringify({clips:await timelineClips(),timecode:await evaluate('document.querySelector(".cc-timeline-timecode")?.textContent')}));
    await eventually(async()=> (await timelineClips()).length===i+1,'stress clip '+(i+1),15000);
    addTimes.push(Date.now()-t);
  }
  report('12-clip workload added 10 clips in '+(Date.now()-addStart)+'ms, per-add wall times '+JSON.stringify(addTimes));
  await clickMatching('.cc-timeline-toolbar button',/fit|适配/i,'stress-fit');
  report('Native aspect options '+JSON.stringify(await evaluate('(()=>{const s=[...document.querySelectorAll("select")].find(s=>[...s.options].some(o=>o.value==="9:16"));return {value:s.value,options:[...s.options].map(o=>({v:o.value,t:o.text}))}})()')));
  await click('select[aria-label="Aspect ratio"]');
  await press('Home','Home',36);
  await press('ArrowDown','ArrowDown',40);
  await press('Enter','Enter',13);
  await delay(500);
  report('Aspect after native key selection '+JSON.stringify(await evaluate('(()=>{const s=[...document.querySelectorAll("select")].find(s=>[...s.options].some(o=>o.value==="9:16"));return {value:s.value,active:document.activeElement?.tagName}})()')));
  await eventually(()=>evaluate('[...document.querySelectorAll("select")].find(s=>[...s.options].some(o=>o.value==="9:16"))?.value==="9:16"'),'9:16 vertical project',10000);
  let stressClips=await timelineClips();
  report('Stress timeline '+JSON.stringify(stressClips));
  await click('.cc-main-tabs button:nth-child(3)');
  await clickMatching('.cc-library-panel button',/Transitions|转场/i,'stress-transition-tab');
  const markers=()=>evaluate('[...document.querySelectorAll(".cc-transition-marker")].map(n=>({title:n.title,x:n.getBoundingClientRect().x}))');
  const selected=()=>evaluate('[...document.querySelectorAll("[data-timeline-clip][data-clip-kind=video]")].sort((a,b)=>a.getBoundingClientRect().x-b.getBoundingClientRect().x).map((n,i)=>({i,selected:n.classList.contains("is-selected"),x:n.getBoundingClientRect().x})).filter(o=>o.selected)');
  report('Stress initial markers '+JSON.stringify(await markers()));
  for(const index of [3,6,9]){
    stressClips=await timelineClips(); await selectClip(stressClips[index]);
    await delay(200);report('Stress selected index '+index+' selection '+JSON.stringify(await selected()));
    const oldCount=(await markers()).length;
    await clickMatching('.cc-transition-browser .cc-resource-card',/cross.{0,2}dissolve|叠化转场/i,'stress-transition-'+index);
    await delay(300);report('Stress transition after index '+index+' '+JSON.stringify(await markers()));
    if((await markers()).length===oldCount)report('Transition count unchanged; retain actual count');
  }
  const actualStressTransitions=(await markers()).length;
  report('Stress actual transition markers '+actualStressTransitions);
  await screenshot('stress-12-clips-vertical.png');
  const stressDir=join(profile,'stress');await mkdir(stressDir,{recursive:true});
  await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:stressDir,eventsEnabled:true});
  await eventually(()=>evaluate("(()=>{const b=[...document.querySelectorAll('.cc-topbar button')].find(b=>b.textContent.trim()==='Export');if(!b||b.disabled)return false;b.setAttribute('data-dot-qa-export','true');return true})()"),'exact stress Export button',15000);
  await click('[data-dot-qa-export]');await eventually(()=>evaluate('!!document.querySelector(".cc-export-panel .cc-export-cta:not(:disabled)")'),'stress export dialog',20000);
  if(await evaluate('document.querySelector(".cc-export-qa-toggle input")?.checked')===true)await click('.cc-export-qa-toggle input');
  assert.equal(await evaluate('document.querySelector(".cc-export-qa-toggle input")?.checked'),false);
  mark=Date.now();await click('.cc-export-cta');
  const stressFile=await eventually(async()=>{const names=(await readdir(stressDir)).filter(n=>n.toLowerCase().endsWith('.mp4'));if(names.length!==1)return null;const path=join(stressDir,names[0]);try{const info=JSON.parse(execFileSync(ffprobePath,['-v','error','-show_entries','stream=codec_type,codec_name,width,height,r_frame_rate,duration:format=duration,size','-of','json',path],{timeout:5000,encoding:'utf8'}));return {path,info};}catch{return null;}},'vertical stress exported file',180000);
  report('Stress 12-clip vertical export wall time '+(Date.now()-mark)+'ms '+JSON.stringify(stressFile.info));
  const sv=stressFile.info.streams.find(s=>s.codec_type==='video');
  assert.equal(sv.width,1080);assert.equal(sv.height,1920);assert.equal(sv.codec_name,'h264');
  assert.ok(Math.abs(Number(stressFile.info.format.duration)-24)<.12);
  assert.equal(providerAttempts.size,0);
  report('PASS 12 clips / '+actualStressTransitions+' visible transitions / 24s 1080×1920 actual export, zero provider attempts'); assert.ok(actualStressTransitions>=4,'expected four transition markers, got '+actualStressTransitions);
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
