// Real Chrome smoke (optional PR job); all browser requests except loopback are blocked.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, stat, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const phase=process.env.PORTABLE_PHASE;
assert.ok(phase==='source'||phase==='target');
const portValue=phase==='source'?5199:5201;
const origin='http://127.0.0.1:'+portValue;
const exchange=process.env.PORTABLE_EXCHANGE;
assert.ok(exchange,'explicit synthetic exchange directory');
const artifact=join(process.env.PORTABLE_ARTIFACT_DIR??'portability-artifacts',phase);
const chromePath = process.env.PORTABLE_CHROME ?? 'google-chrome';
const ffmpegPath = process.env.OPENCHATCUT_FFMPEG ?? 'ffmpeg';
const ffprobePath = process.env.OPENCHATCUT_FFPROBE ?? 'ffprobe';
const profile = await mkdtemp(join(tmpdir(), 'openchatcut-portability-'+phase+'-browser-'));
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
  const server = start(process.execPath, ['scripts/dev-profile.mjs', '--host', '127.0.0.1', '--port', String(portValue), '--strictPort', '--open=false']);
  for (const stream of [server.stdout, server.stderr]) stream.on('data', (chunk) => {
    serverLog.push(String(chunk));
    if (serverLog.length > 20) serverLog.shift();
  });
  await eventually(async () => (await fetch(origin)).ok, 'local Vite HTTP entrypoint');
  report('Loopback '+phase+' server ready on '+origin+'; HOME '+process.env.HOME);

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
    } else if (event.method === 'Page.fileChooserOpened') {
      chooser = event.params;
    }
  });
  await send('Page.enable');
  await send('DOM.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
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
  captureFailure = () => screenshot('portability-failure.png');
  observeFailure = async () => ({
    page: await evaluate(`(() => ({stored: localStorage.getItem('cc.locale'), lang:document.documentElement.lang, dir:document.documentElement.dir, route:location.hash, title:document.querySelector('.cc-dashboard-quickstart h2')?.textContent, ready:document.readyState,
       preview: [...document.querySelectorAll('.cc-preview-canvas canvas, .cc-preview-canvas video')].map(node => ({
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
  async function clickMatching(selector, regex, label) {
    const expression = '(() => {const r=new RegExp('+JSON.stringify(regex.source)+','+JSON.stringify(regex.flags)+');const n=[...document.querySelectorAll('+JSON.stringify(selector)+')].find(b=>r.test((b.getAttribute("aria-label")??"")+" "+(b.textContent??"")+" "+(b.getAttribute("data-tip")??"")));if(!n||n.disabled)return false;n.scrollIntoView({block:"nearest",inline:"nearest"});n.setAttribute("data-dot-qa-match",'+JSON.stringify(label)+');return true;})()';
    await eventually(()=>evaluate(expression),label,15000);
    await click('[data-dot-qa-match="'+label+'"]');
  }
  const timelineClips=()=>evaluate('[...document.querySelectorAll(\'[data-timeline-clip][data-clip-kind="video"]\')].map(c=>{const r=c.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,frames:Number(c.querySelector("[data-cc-live-duration]")?.getAttribute("data-cc-live-duration")),text:c.querySelector(".cc-clip-label")?.textContent}}).sort((a,b)=>a.x-b.x)');
  const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
  const projectNames=()=>evaluate("Array.from(document.querySelectorAll('main div[dir=auto]>bdi'),n=>n.textContent.trim())");
  const newDoc=await send('Page.addScriptToEvaluateOnNewDocument',{source:"try {localStorage.setItem('cc.locale','en')}catch{}"});
  await viewport(1280,800);
  await send('Page.navigate',{url:origin+'/'});
  await eventually(async()=>{const names=await projectNames();return names.length?names:null},'fresh dashboard projects visible',30000);
  const seeded=await projectNames();
  assert.deepEqual(seeded,['Example project'],'fresh independent browser profile only has seeded example');
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:newDoc.identifier});
  report(phase+' fresh project names: '+JSON.stringify(seeded));
  await screenshot('fresh-dashboard.png');
  if(phase==='source'){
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

  // Exercise the real first-edit action through the editor's empty preview
  // file picker. The only uploaded fixture is a tiny synthetic silent clip,
  // created with the runner's existing FFmpeg; no downloads or paid models.
  execFileSync(ffmpegPath, ['-version'], { timeout: 5000, stdio: 'ignore' });
  const fixture = join(profile, 'dashboard-smoke-silent-teal.mp4');
  execFileSync(ffmpegPath, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=0x2bc8ad:s=320x180:r=30:d=1',
    '-f','lavfi','-i','color=c=0xe66a26:s=320x180:r=30:d=1',
    '-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0[v]','-map','[v]',
    '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', fixture,
  ], { timeout: 20000, stdio: 'pipe' });
  const probe = JSON.parse(execFileSync(ffprobePath, [
    '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,duration',
    '-of', 'json', fixture,
  ], { timeout: 5000, encoding: 'utf8' }));
  assert.equal(probe.streams.length, 1, 'fixture contains exactly one video stream (silent)');
  assert.equal(probe.streams[0].codec_type, 'video');
  assert.equal(probe.streams[0].codec_name, 'h264');
  report('Synthetic fixture: silent H.264 320×180 30fps, teal then orange, 1s each');

  assert.equal(await evaluate("localStorage.setItem('cc.autoTranscribeIngest', 'off'); localStorage.getItem('cc.autoTranscribeIngest')"), 'off');
  report('Auto-transcription disabled in this isolated test profile via its supported preference; manual editing only');
  await eventually(() => evaluate("!!document.querySelector('.cc-preview-empty:not(:disabled)')"), 'empty preview import button');
  chooser = null;
  await click('.cc-preview-empty');
  await eventually(() => chooser, 'preview media file chooser', 10000);
  assert.ok(chooser.backendNodeId, 'preview chooser must target actual input');
  const mediaInput = await send('DOM.describeNode', { backendNodeId: chooser.backendNodeId });
  assert.equal(mediaInput.node.nodeName, 'INPUT');
  const mediaAttrs = mediaInput.node.attributes ?? [];
  assert.ok(mediaAttrs.includes('file') && mediaAttrs.some(value => value.includes('video/*')), 'chooser accepts video media');
  await send('DOM.setFileInputFiles', { files: [fixture], backendNodeId: chooser.backendNodeId });
  report('Actual preview picker selected only the synthetic silent local video');

  const clip = await eventually(async () => evaluate(`(() => {
    const videos = [...document.querySelectorAll('[data-timeline-clip][data-clip-kind="video"]')];
    const audio = document.querySelectorAll('[data-timeline-clip][data-clip-kind="audio"]').length;
    const preview = document.querySelector('.cc-preview-canvas');
    if (videos.length !== 1 || audio !== 0 || !preview) return null;
    const name = videos[0].querySelector('.cc-clip-label')?.textContent;
    const frames = Number(videos[0].querySelector('[data-cc-live-duration]')?.getAttribute('data-cc-live-duration'));
    if (!name?.includes('dashboard-smoke-silent-teal') || Math.abs(frames - 60) > 1 || !Number.isFinite(frames)) return null;
    return {name, frames, audio};
  })()`), 'imported video timeline clip and preview', 90000);
  report(`Timeline: ${clip.name}; ${clip.frames} frames; audio clips=${clip.audio}`);
  await screenshot('dashboard-imported-timeline.png');
  assert.ok(localMediaRequests.has('POST:/upload'), 'local upload proxy actually received the synthetic media');
  assert.equal(providerAttempts.size, 0, 'no known AI/provider invocation attempted');
  report(`Observed loopback media routes: ${[...localMediaRequests].sort().join(', ')}`);
  report('Known AI/provider invocation attempts: 0');

  // Test real editing before export.
  await clickMatching('.cc-timeline-toolbar button',/fit|适配/i,'zoom-fit');
  let clips=await eventually(async()=>{const a=await timelineClips();return a.length===1&&a[0].w>60?a:null},'timeline zoom fit spans visible clip',10000);
  const midpoint=await evaluate('(() => {const r=document.querySelector(".cc-timeline-ruler").getBoundingClientRect();return {x:'+(clips[0].x+clips[0].w/2)+',y:r.top+r.height/2};})()');
  await clickPoint(midpoint);
  report('Real ruler seek: '+await evaluate("document.querySelector('.cc-timeline-timecode')?.textContent"));
  await clickMatching('.cc-timeline-toolbar button',/split.*playhead|切分选中片段/i,'split');
  clips=await eventually(async()=>{const a=await timelineClips();return a.length===2&&a.every(c=>c.frames===30)?a:null},'actual split yields two exactly 30-frame clips',10000);
  report('Split clips: '+JSON.stringify(clips));
  await clickPoint({x:clips[1].x+clips[1].w/2,y:clips[1].y+clips[1].h/2});
  await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Delete',code:'Delete',windowsVirtualKeyCode:46,nativeVirtualKeyCode:46});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Delete',code:'Delete',windowsVirtualKeyCode:46,nativeVirtualKeyCode:46});
  await eventually(async()=>{const a=await timelineClips();return a.length===1&&a[0].frames===30?a:null},'delete selected second clip',10000);
  await clickMatching('.cc-topbar button',/undo|撤销/i,'undo');
  await eventually(async()=> (await timelineClips()).length===2,'actual Undo restores second clip',10000);
  await clickMatching('.cc-topbar button',/redo|重做/i,'redo');
  clips=await eventually(async()=>{const a=await timelineClips();return a.length===1&&a[0].frames===30?a:null},'Redo removes second clip again',10000);
  const retainedFrames=clips[0].frames;
  report('Reversible split/delete/undo/redo complete: retained '+retainedFrames+' frames');
  await screenshot('cut-redo.png');
  const captionText='مرحبا 2026 AI';
  await clickMatching('.cc-main-tabs button',/captions/i,'captions-tab');
  await eventually(()=>evaluate("!!document.querySelector('.cc-cap-empty .cc-cap-btn.primary')"),'manual caption create',10000);
  await click('.cc-cap-empty .cc-cap-btn.primary');
  await eventually(()=>evaluate("!!document.querySelector('.cc-cap-manual-compose textarea')"),'manual caption composer',10000);
  const inputText=async(sel,value)=>{
    await evaluate('(() => {const n=document.querySelector('+JSON.stringify(sel)+');n.scrollIntoView({block:"nearest",inline:"nearest"});n.focus();if(n.select)n.select();})()');
    await send('Input.insertText',{text:value});
    assert.equal(await evaluate('document.querySelector('+JSON.stringify(sel)+').value'),value);
  };
  await inputText('.cc-cap-manual-compose textarea',captionText);
  await inputText('.cc-cap-manual-controls .cc-cap-time-field:nth-of-type(1) input','0.1');
  await inputText('.cc-cap-manual-controls .cc-cap-time-field:nth-of-type(2) input','0.7');
  await evaluate("document.querySelector('.cc-cap-manual-compose button.primary').scrollIntoView({block:'nearest'})");
  await click('.cc-cap-manual-compose button.primary');
  await eventually(()=>evaluate('[...document.querySelectorAll(".cc-cap-manual-text")].some(n=>n.value==='+JSON.stringify(captionText)+')'),'manual caption stored in cue list',10000);
  report('Mixed-script caption added at 0.1–0.8s: '+captionText);
  await screenshot('manual-caption-created.png');
  const sourceRoute=await evaluate('location.hash');
  const sourceName=await evaluate("document.querySelector('.cc-topbar-title bdi')?.textContent?.trim()");
  assert.ok(sourceName && sourceRoute.startsWith('#/editor/'));
  await click('.cc-topbar > button.cc-tip');
  await eventually(()=>evaluate(`(() => {
    const open=[...document.querySelectorAll('button[title]')].find(b=>b.title==='Open '+${JSON.stringify(sourceName)});
    const exp=open?.parentElement?.querySelector('button[title*="Export as streaming .ccproj"]');
    if(!exp||exp.disabled)return false;
    exp.scrollIntoView({block:'nearest'});exp.setAttribute('data-portable-export','true');return true;
  })()`),'actual source card package export',30000);
  const downloadDir=join(profile,'exports');
  await mkdir(downloadDir,{recursive:true});await mkdir(exchange,{recursive:true});
  await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir,eventsEnabled:true});
  await screenshot('source-dashboard-export-card.png');
  await click('[data-portable-export]');
  const result=await eventually(async()=>{
    const names=(await readdir(downloadDir)).filter(n=>n.endsWith('.ccproj'));
    if(names.length!==1)return null;
    try {
      const file=join(downloadDir,names[0]),raw=await readFile(file);
      if(raw.length<1000)return null;
      const records=raw.toString('utf8').trim().split('\n').map(JSON.parse);
      if(records.at(-1)?.type!=='media-end')return null;
      return {name:names[0],raw,records};
    }catch{return null}
  },'actual completed .ccproj download with media-end record',60000);
  const {raw,records}=result;
  const manifest=records[0];
  assert.equal(manifest.format,'openchatcut-project@2');assert.equal(manifest.type,'manifest');
  assert.equal(manifest.name,sourceName);
  assert.ok(JSON.stringify(manifest.doc).includes(captionText),'mixed caption carried in actual manifest');
  const videos=manifest.doc.timelines.flatMap(t=>t.items).filter(i=>i.kind==='video');
  assert.equal(videos.length,1);assert.equal(videos[0].durationInFrames,retainedFrames);
  const starts=records.filter(r=>r.type==='media-start');
  const ends=records.filter(r=>r.type==='media-end');
  assert.equal(starts.length,1);assert.equal(ends.length,1);
  const media=starts[0];assert.equal(ends[0].src,media.src);assert.ok(media.src.startsWith('/media/uploads/'));
  assert.equal(videos[0].src,media.src,'retained clip points to carried media');
  const bytes=Buffer.concat(records.filter(r=>r.type==='media-chunk').map(r=>Buffer.from(r.data,'base64')));
  assert.equal(bytes.length,media.bytes);assert.ok(bytes.length>1000);
  const mediaHash=sha256(bytes),packageHash=sha256(raw);
  const receipt={sourceOrigin:origin,sourceRoute,sourceName,captionText,retainedFrames,sourceSrc:media.src,mediaHash,mediaBytes:bytes.length,mediaName:media.name,packageHash,packageBytes:raw.length};
  await writeFile(join(exchange,'portable.ccproj'),raw);
  await writeFile(join(exchange,'receipt.json'),JSON.stringify(receipt,null,2));
  await eventually(()=>evaluate(`document.body.innerText.includes('Exported "'+${JSON.stringify(sourceName)}+'" (1 assets included)')`),'actual UI reports package with one asset',10000);
  report('Downloaded real package: '+JSON.stringify(receipt));
  await screenshot('source-package-export-complete.png');
  assert.equal(providerAttempts.size,0);
  report('PASS source actual cut/caption and package export. Destination receives only .ccproj + metadata receipt.');
  } else {
  const receipt=JSON.parse(await readFile(join(exchange,'receipt.json'),'utf8'));
  assert.notEqual(origin,receipt.sourceOrigin);
  let sourceReachable=false;
  try{await fetch(receipt.sourceOrigin+'/',{signal:AbortSignal.timeout(2000)});sourceReachable=true;}catch{}
  assert.equal(sourceReachable,false,'source server fully stopped before destination import');
  const packagePath=join(exchange,'portable.ccproj');
  assert.equal(sha256(await readFile(packagePath)),receipt.packageHash);
  const expectedPath='/media/uploads/sha256-'+receipt.mediaHash+'.mp4';
  for(const path of [receipt.sourceSrc,expectedPath]){
    const response=await fetch(origin+path);assert.equal(response.ok,false,'new destination does not contain original or content-addressed asset: '+path);
    report('Before import target '+path+' -> HTTP '+response.status);
  }
  assert.equal(await evaluate("localStorage.setItem('cc.autoTranscribeIngest','off');localStorage.getItem('cc.autoTranscribeIngest')"),'off');
  await eventually(()=>evaluate("!!document.querySelector('.cc-dashboard-secondary:not(:disabled)')"),'actual open saved project button');
  chooser=null;
  await click('.cc-dashboard-secondary');
  await eventually(()=>chooser,'actual portable project import file chooser',10000);
  const input=await send('DOM.describeNode',{backendNodeId:chooser.backendNodeId});
  assert.equal(input.node.nodeName,'INPUT');assert.ok(input.node.attributes.some(v=>v.includes('.ccproj')));
  await send('DOM.setFileInputFiles',{files:[packagePath],backendNodeId:chooser.backendNodeId});
  await eventually(()=>evaluate(`document.body.innerText.includes('Imported "'+${JSON.stringify(receipt.sourceName)}+'" (assets 1/1)')`),'actual imported project card assets 1/1',60000);
  const names=await projectNames();assert.deepEqual([...names].sort(),['Example project',receipt.sourceName].sort());
  report('Fresh destination UI reports assets 1/1; project names '+JSON.stringify(names));
  await screenshot('target-import-complete.png');
  await eventually(()=>evaluate(`(() => {const node=[...document.querySelectorAll('button[title]')].find(b=>b.title==='Open '+${JSON.stringify(receipt.sourceName)});if(!node)return false;node.setAttribute('data-portable-open','true');return true;})()`),'actual imported project card');
  await click('[data-portable-open]');
  await eventually(()=>evaluate("location.hash.startsWith('#/editor/') && !!document.querySelector('.cc-topbar-title')"),'imported editor open');
  const importedRoute=await evaluate('location.hash');
  assert.notEqual(importedRoute,receipt.sourceRoute,'destination creates distinct project ID');
  const imported=await eventually(async()=>{const a=await timelineClips();return a.length===1&&a[0].frames===receipt.retainedFrames?a[0]:null},'destination one retained video at same frame duration',30000);
  assert.ok(imported.text?.includes('dashboard-smoke-silent-teal'));
  const retainedFrames=receipt.retainedFrames,captionText=receipt.captionText;
  report('Imported project route '+importedRoute+' distinct from source '+receipt.sourceRoute+'; retained video '+JSON.stringify(imported));
  const restored=await fetch(origin+expectedPath);
  assert.equal(restored.status,200,'actual destination server serves restored content-addressed media');
  const restoredBytes=Buffer.from(await restored.arrayBuffer());
  assert.equal(restoredBytes.length,receipt.mediaBytes);
  assert.equal(sha256(restoredBytes),receipt.mediaHash,'restored byte hash equals media carried in package');
  report('Restored media verified byte-for-byte at target: '+restoredBytes.length+' bytes; SHA256 '+receipt.mediaHash);
  await clickMatching('.cc-main-tabs button',/captions/i,'target-captions');
  await eventually(()=>evaluate('[...document.querySelectorAll(".cc-cap-manual-text")].some(n=>n.value==='+JSON.stringify(captionText)+')'),'exact imported mixed caption in cue list',15000);
  await screenshot('target-caption-reopened.png');
  await evaluate("document.querySelector('.cc-cap-manual-row input[type=number]').scrollIntoView({block:'nearest'})");
  await click('.cc-cap-manual-row input[type=number]');
  const preview=await eventually(()=>evaluate('(() => {const c=document.querySelector(".cc-preview-canvas");if(!c)return null;const candidates=[...c.querySelectorAll("div,span")].filter(e=>e.textContent.includes("مرحبا")&&e.textContent.includes("2026")&&e.textContent.includes("AI"));const n=candidates.reverse().find(e=>getComputedStyle(e).direction==="rtl");if(!n)return null;const r=n.getBoundingClientRect();return r.width>0&&r.height>0?{text:n.textContent,dir:getComputedStyle(n).direction,width:r.width,height:r.height}:null})()'),'actual imported mixed caption in preview',20000);
  report('Imported preview caption '+JSON.stringify(preview));await screenshot('target-mixed-caption-preview.png');
  const downloadDir = join(profile, 'exports');
  await mkdir(downloadDir,{recursive:true});
  await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir,eventsEnabled:true});
  const projectRoute = await evaluate('location.hash');
  const projectName = await evaluate("document.querySelector('.cc-topbar-title bdi')?.textContent?.trim()");
  assert.ok(projectName && projectRoute.startsWith('#/editor/'),'actual project identity recorded');
  await eventually(() => evaluate(`(() => {
    const button=[...document.querySelectorAll('.cc-topbar button')].find(b=>b.textContent.trim()==='Export');
    if(!button || button.disabled) return false;
    button.setAttribute('data-dot-qa-export','true');return true;
  })()`),'actual topbar Export control',10000);
  await click('[data-dot-qa-export]');
  await eventually(() => evaluate("!!document.querySelector('.cc-export-panel .cc-export-cta:not(:disabled)')"),'video-export dialog',20000);
  assert.equal(await evaluate("document.querySelector('.cc-export-select')?.value"),'h264','default MP4 H.264');
  const checkbox = await evaluate("document.querySelector('.cc-export-qa-toggle input')?.checked");
  if(checkbox===true) await click('.cc-export-qa-toggle input');
  assert.equal(await evaluate("document.querySelector('.cc-export-qa-toggle input')?.checked"),false,'Auto QA disabled through real UI; no model calls');
  const dest=await evaluate("document.querySelector('.cc-export-destination strong')?.textContent");
  assert.ok(dest && /download/i.test(dest), 'browser downloads destination: '+dest);
  const output = await evaluate("document.querySelector('.cc-export-output')?.innerText");
  report('Export dialog: '+JSON.stringify({destination:dest,output,codec:'h264',autoQa:false}));
  await screenshot('export-dialog.png');
  await click('.cc-export-cta');
  const file=await eventually(async ()=>{
    const names = (await readdir(downloadDir)).filter(n=>n.toLowerCase().endsWith('.mp4'));
    if(names.length!==1) return null;
    const candidate=join(downloadDir,names[0]);
    try {
      const stats=await stat(candidate);
      if(stats.size<1000) return null;
      const info=JSON.parse(execFileSync(ffprobePath,['-v','error','-show_entries','stream=codec_type,codec_name,width,height,r_frame_rate,duration:format=duration,size','-of','json',candidate],{timeout:5000,encoding:'utf8'}));
      return {candidate,name:names[0],info};
    }catch {return null;}
  },'completed real browser download (MP4 verified by ffprobe)',120000);
  const video=file.info.streams.find(x=>x.codec_type==='video');
  assert.equal(video?.codec_name,'h264');
  const duration=Number(file.info.format?.duration??video?.duration);
  assert.ok(Math.abs(duration-retainedFrames/30)<0.11, 'export duration matches retained frames, got '+duration);
  const rgb=execFileSync(ffmpegPath,['-hide_banner','-loglevel','error','-ss','0.9','-i',file.candidate,'-vf','scale=1:1,format=rgb24','-frames:v','1','-f','rawvideo','pipe:1'],{timeout:15000});
  assert.ok(rgb[0]<100&&rgb[1]>130&&rgb[2]>100,'actual MP4 frame is teal, got '+Array.from(rgb).join(','));
  const frameAt=(time,label)=>execFileSync(ffmpegPath,['-hide_banner','-loglevel','error','-y','-ss',String(time),'-i',file.candidate,'-frames:v','1',join(artifact,label)],{timeout:15000});
  frameAt(0,'before-caption.png');frameAt(0.4,'caption-burned.png');frameAt(0.9,'after-caption.png');
  const readFrame=time=>execFileSync(ffmpegPath,['-hide_banner','-loglevel','error','-ss',String(time),'-i',file.candidate,'-vf','scale=320:180,format=rgb24','-frames:v','1','-f','rawvideo','pipe:1'],{timeout:15000});
  const before=readFrame(0),during=readFrame(0.4),after=readFrame(0.9);
  const changed=(a,b)=>{let n=0;for(let i=0;i<a.length&&i<b.length;i+=3){if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>100)n++;}return n;};
  const changes={beforeDuring:changed(before,during),duringAfter:changed(during,after),beforeAfter:changed(before,after)};
  report('Caption timing frame differences: '+JSON.stringify(changes));
  assert.ok(changes.beforeDuring>100&&changes.duringAfter>100&&changes.beforeAfter<100,'caption pixels differ inside cue only');
  report('Exported frames written before/during/after caption for visual validation');
  report('Downloaded MP4: '+JSON.stringify({name:file.name,video,duration,size:file.info.format?.size,rgb:Array.from(rgb),audioStreams:file.info.streams.filter(x=>x.codec_type==='audio').length}));
  report('Actual export routes observed: '+JSON.stringify([...localMediaRequests].filter(s=>/export/.test(s))));
  await eventually(()=>evaluate("!!document.querySelector('.cc-export-progress.completed') || document.querySelector('.cc-export-cta')?.textContent?.trim()==='Done'"),'completed UI progress',30000);
  await screenshot('export-completed.png');
  await click('.cc-export-close');
  assert.equal(providerAttempts.size,0,'no provider invocation attempted on restored project');
  report('PASS independent destination import → restored clip/caption/pixels → actual MP4 export, source server stopped; no real assets/providers.');
  }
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
      try { process.kill(-child.pid, 'SIGTERM'); } catch { /* exited */ }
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
