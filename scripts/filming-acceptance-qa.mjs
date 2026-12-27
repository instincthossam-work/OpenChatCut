// Real Chrome smoke (optional PR job); all browser requests except loopback are blocked.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, copyFile, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:5199';
const artifact = process.env.DEMO_ARTIFACT_DIR ?? 'filming-demo-artifacts';
const chromePath = process.env.DEMO_CHROME ?? 'google-chrome';
const ffmpegPath = process.env.OPENCHATCUT_FFMPEG ?? 'ffmpeg';
const ffprobePath = process.env.OPENCHATCUT_FFPROBE ?? 'ffprobe';
const profile = await mkdtemp(join(tmpdir(), 'openchatcut-demo-browser-'));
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
  captureFailure = () => screenshot('filming-demo-failure.png');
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
  for(const [name,color,markColor,x] of [['qa-teal','0x2bc8ad','0xf7eeda',24],['qa-orange','0xe66a26','0x214a6b',280]]){
    const path=join(profile,name+'.mp4');
    execFileSync(ffmpegPath,['-hide_banner','-loglevel','error','-y','-f','lavfi','-i','color=c='+color+':s=360x640:r=30:d=6','-vf','drawbox=x='+x+':y=28:w=48:h=48:color='+markColor+':t=fill','-an','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',path],{timeout:20000});
    fixtures.push(path);
  }
  await evaluate("localStorage.setItem('cc.autoTranscribeIngest','off')");
  chooser=null;await clickMatching('.cc-media-toolbar button',/upload media|上传素材/i,'upload');
  await eventually(()=>chooser,'actual media chooser',10000);
  await send('DOM.setFileInputFiles',{files:fixtures,backendNodeId:chooser.backendNodeId});
  await eventually(()=>evaluate('[...document.querySelectorAll(".cc-asset-card")].filter(c=>/qa-(teal|orange)/.test(c.textContent)).length===2'),'two geometric video cards imported',60000);
  report('Imported two 6-second 360x640 silent original geometric clips');
  await clickMatching('.cc-asset-card',/qa-teal/,'clip-teal',true);
  await eventually(async()=> (await timelineClips()).length===1,'first clip actual timeline',15000);
  await clickMatching('.cc-asset-card',/qa-orange/,'clip-orange',true);
  await eventually(async()=> (await timelineClips()).length===2,'second clip actual timeline',15000);
  await clickMatching('.cc-timeline-toolbar button',/fit|适配/i,'fit-12sec');
  let clips=await eventually(async()=>{const c=await timelineClips();return c.length===2&&c.every(x=>x.frames===180&&x.w>30)?c:null},'two 180-frame clips',15000);
  const totalFrames=clips.reduce((a,c)=>a+c.frames,0);assert.equal(totalFrames,360);
  await delay(5000);
  const selectClip=async(c)=>clickPoint({x:c.x+c.w/2,y:c.y+c.h/2});
  await selectClip(clips[0]);
  const mid=await evaluate('(() => {const r=document.querySelector(".cc-timeline-ruler").getBoundingClientRect();return {x:'+(clips[0].x+clips[0].w/2)+',y:r.top+r.height/2};})()');
  await clickPoint(mid);await press('c','KeyC',67);
  await eventually(async()=> (await timelineClips()).length===3,'actual keyboard C split',15000);
  const split=await timelineClips();assert.equal(split.reduce((a,c)=>a+c.frames,0),360,'split preserves frames');
  await press('z','KeyZ',90,2);
  clips=await eventually(async()=>{const c=await timelineClips();return c.length===2&&c.every(x=>x.frames===180)?c:null},'one keyboard Ctrl+Z restores both clips',15000);
  report('Actual C split and one Ctrl+Z restored 2×180 frames');
  await screenshot('split-undo-restored.png');
  await click('select[aria-label="Aspect ratio"]');
  await press('Home','Home',36);await press('ArrowDown','ArrowDown',40);await press('Enter','Enter',13);
  await eventually(()=>evaluate('[...document.querySelectorAll("select")].find(s=>[...s.options].some(o=>o.value==="9:16"))?.value==="9:16"'),'9:16 project selection',10000);
  report('Actual native aspect control selected 9:16');

  const caption='مرحبا OpenChatCut 2026';
  let captionApplied=false;
  const captionValue=()=>evaluate(`[...document.querySelectorAll('.cc-cap-manual-text')].some(e=>e.value===${JSON.stringify(caption)})`);
  async function fillInput(selector,value) {
    await evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'nearest',inline:'nearest'})`);
    await click(selector);await press('a','KeyA',65,2);
    await send('Input.insertText',{text:value});
    await eventually(()=>evaluate(`document.querySelector(${JSON.stringify(selector)})?.value===${JSON.stringify(value)}`),'typed field '+selector,3000);
  }
  try{
    await clickMatching('.cc-main-tabs button',/^\s*Captions\s*$/i,'caption-tab');
    await clickMatching('.cc-cap-panel button',/add captions manually/i,'manual-captions');
    await eventually(()=>evaluate('!!document.querySelector(".cc-cap-manual-compose textarea")'),'manual caption composer',12000);
    await fillInput('.cc-cap-manual-compose textarea',caption);
  }catch(error) {
    // Handle only selector ambiguity; continue below if composer and mixed text are present.
    report('Caption setup observation: '+error.message);
  }
  try{
    assert.equal(await evaluate('document.querySelector(".cc-cap-manual-compose textarea")?.value'),caption,'mixed-script text staged');
    await fillInput('.cc-cap-manual-controls label:nth-child(1) input','2');
    await fillInput('.cc-cap-manual-controls label:nth-child(2) input','2');
    await clickMatching('.cc-cap-manual-compose button',/^\s*Add caption\s*$/i,'add-manual-cue');
    await eventually(captionValue,'manual mixed-script caption saved in UI',10000);
    captionApplied=true;report('Manual caption accepted at 2–4s: '+caption);
    await screenshot('manual-caption.png');
  }catch(error){report('CAPTION NOT PROVEN: '+error.message);await screenshot('caption-incomplete.png');}
  await click('.cc-main-tabs button:nth-child(3)');
  clips=await timelineClips();await selectClip(clips[1]);
  const markers=()=>evaluate('[...document.querySelectorAll(".cc-transition-marker")].map(n=>({title:n.title,x:n.getBoundingClientRect().x}))');
  let transitionApplied=false;
  try{
    await clickMatching('.cc-library-panel button',/Transitions|转场/i,'transitions');
    await clickMatching('.cc-transition-browser .cc-resource-card',/cross.{0,2}dissolve|叠化转场/i,'cross-dissolve');
    const marker=await eventually(async()=>{const m=await markers();return m.length===1?m[0]:null},'one Cross Dissolve',12000);
    transitionApplied=true;report('Applied one transition '+JSON.stringify(marker));
  }catch(error){report('TRANSITION NOT PROVEN: '+error.message);await screenshot('transition-incomplete.png');}
  const route=await evaluate('location.hash');
  await delay(2500);
  await screenshot('timeline-before-reopen.png');
  const beforeReload=await evaluate('performance.timeOrigin');
  await send('Page.reload',{ignoreCache:false});
  await eventually(()=>evaluate('performance.timeOrigin!=='+JSON.stringify(beforeReload)+' && location.hash==='+JSON.stringify(route)+' && !!document.querySelector(".cc-topbar")'),'same project after actual browser reload',45000);
  clips=await eventually(async()=>{const c=await timelineClips();return c.length===2&&c.every(x=>x.frames===180)?c:null},'saved two full clips after reopen',45000);
  await eventually(()=>evaluate('[...document.querySelectorAll("select")].find(s=>[...s.options].some(o=>o.value==="9:16"))?.value==="9:16"'),'saved 9:16 after reload');
  if(transitionApplied)assert.equal((await markers()).length,1,'transition persisted');
  if(captionApplied){
    try{await clickMatching('.cc-main-tabs button',/^\s*Captions\s*$/i,'caption-reopen');await eventually(captionValue,'caption persists after reopen',12000);report('Mixed-script manual caption persisted after reopen');}catch(error){captionApplied=false;report('CAPTION REOPEN NOT PROVEN: '+error.message);}
  }
  report('Project saved/reopened with 360 frames, 9:16, transitions='+JSON.stringify(await markers()));
  await screenshot('timeline-reopened.png');

  async function exportDemo(kind){
    const downloadDir=join(profile,'export-'+kind);await mkdir(downloadDir,{recursive:true});
    await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir,eventsEnabled:true});
    await eventually(()=>evaluate("(()=>{const b=[...document.querySelectorAll('.cc-topbar button')].find(b=>b.textContent.trim()==='Export');if(!b||b.disabled)return false;b.setAttribute('data-dot-qa-export','true');return true})()"),'actual Export button',15000);
    await click('[data-dot-qa-export]');
    await eventually(()=>evaluate('!!document.querySelector(".cc-export-panel .cc-export-cta:not(:disabled)")'),'actual export dialog',20000);
    if(await evaluate('document.querySelector(".cc-export-qa-toggle input")?.checked')===true)await click('.cc-export-qa-toggle input');
    const autoQA=await evaluate('document.querySelector(".cc-export-qa-toggle input")?.checked');
    assert.ok(autoQA===false||autoQA===undefined,'no Auto QA provider invoked');
    await screenshot(kind+'-export-dialog.png');
    const started=Date.now();await click('.cc-export-cta');
    const file=await eventually(async()=>{const names=(await readdir(downloadDir)).filter(n=>n.toLowerCase().endsWith('.mp4'));if(names.length!==1)return null;const path=join(downloadDir,names[0]);try{const info=JSON.parse(execFileSync(ffprobePath,['-v','error','-show_entries','stream=codec_type,codec_name,width,height,r_frame_rate,duration:format=duration,size','-of','json',path],{timeout:5000,encoding:'utf8'}));return {path,info};}catch{return null;}},kind+' actual MP4 file',150000);
    await copyFile(file.path,join(artifact,kind+'-demo.mp4'));
    await writeFile(join(artifact,kind+'-ffprobe.json'),JSON.stringify(file.info,null,2));
    report(kind+' actual export '+(Date.now()-started)+'ms '+JSON.stringify(file.info));
    const video=file.info.streams.find(s=>s.codec_type==='video');
    assert.equal(video.codec_name,'h264');assert.equal(video.width,1080);assert.equal(video.height,1920);
    assert.ok(Math.abs(Number(file.info.format.duration)-12)<0.15,'12-second project duration');
    assert.equal(file.info.streams.filter(s=>s.codec_type==='audio').length,0,'silent output actual');
    const rgb=(t)=>Array.from(execFileSync(ffmpegPath,['-hide_banner','-loglevel','error','-ss',String(t),'-i',file.path,'-vf','crop=10:10:525:800,scale=1:1,format=rgb24','-frames:v','1','-f','rawvideo','pipe:1'],{timeout:15000}));
    const samples=[1,3,5.5,5.8,6,6.2,6.5,10].map(t=>({t,rgb:rgb(t)}));report(kind+' center-video pixel samples '+JSON.stringify(samples));
    for(const t of [1,3,6,10])execFileSync(ffmpegPath,['-hide_banner','-loglevel','error','-y','-ss',String(t),'-i',file.path,'-frames:v','1',join(artifact,kind+'-frame-'+t+'.png')],{timeout:15000});
    const raster=t=>execFileSync(ffmpegPath,['-hide_banner','-loglevel','error','-ss',String(t),'-i',file.path,'-vf','scale=270:480,format=rgb24','-frames:v','1','-f','rawvideo','pipe:1'],{timeout:15000});
    const a=raster(1),b=raster(3);let changedPixels=0;for(let i=0;i<a.length;i+=3)if(Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]))>35)changedPixels++;
    report(kind+' same static first source frame 1s vs 3s changed pixels (>35 per channel) at 270x480: '+changedPixels+' (caption raster difference, not Arabic glyph-order proof)');
    assert.ok(samples[0].rgb[0]<100&&samples[0].rgb[1]>130&&samples[0].rgb[2]>100,'first source teal');
    assert.ok(samples.at(-1).rgb[0]>140&&samples.at(-1).rgb[2]<90,'last source orange');
    if(kind==='transition')assert.ok(samples.slice(2,7).some(x=>x.rgb[0]>75&&x.rgb[0]<195&&x.rgb[1]>95&&x.rgb[2]>65&&x.rgb[2]<160),'actual intermediate transition pixels');
    if(captionApplied)assert.ok(changedPixels>100,'visible difference during manual caption');
    await screenshot(kind+'-export-completed.png');
    return true;
  }
  let transitionPass=false,hardCutPass=false;
  if(transitionApplied){
    try{transitionPass=await exportDemo('transition');}catch(error){report('TRANSITION EXPORT FAILED: '+error.message);await screenshot('transition-export-failure.png');}
  }
  if(!transitionPass){
    // Same frozen build/project: recover via reload if export dialog is stalled; then remove actual UI transition.
    await send('Page.reload',{ignoreCache:false});
    await eventually(()=>evaluate('location.hash==='+JSON.stringify(route)+' && !!document.querySelector(".cc-topbar")'),'recover exact same project',45000);
    if((await markers()).length){
      const point=await evaluate('(()=>{const r=document.querySelector(".cc-transition-marker").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()');
      await send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'right',clickCount:1});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'right',clickCount:1});
      await clickMatching('[role="menu"] button',/remove transition/i,'remove-transition');
      await eventually(async()=> (await markers()).length===0,'hard-cut control no transition',8000);
    }
    try{hardCutPass=await exportDemo('hardcut');}catch(error){report('HARD-CUT EXPORT FAILED: '+error.message);await screenshot('hardcut-export-failure.png');}
  }
  assert.equal(providerAttempts.size,0,'no provider attempts');
  report('RESULT '+JSON.stringify({captionApplied,transitionApplied,transitionPass,hardCutPass,artifacts:'MP4 + ffprobe + selected decoded PNGs when export succeeded'}));
  assert.ok(transitionPass&&captionApplied,'full filming acceptance requires transition and manual caption; hard-cut is a control only');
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
