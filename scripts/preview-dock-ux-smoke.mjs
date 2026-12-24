// Real Chrome smoke (optional PR job); all browser requests except loopback are blocked.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:5199';
const artifact = process.env.PREVIEW_DOCK_ARTIFACT_DIR ?? 'preview-dock-artifacts';
const chromePath = process.env.PREVIEW_DOCK_CHROME ?? 'google-chrome';
const ffmpegPath = process.env.OPENCHATCUT_FFMPEG ?? 'ffmpeg';
const ffprobePath = process.env.OPENCHATCUT_FFPROBE ?? 'ffprobe';
const profile = await mkdtemp(join(tmpdir(), 'openchatcut-preview-dock-browser-'));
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
        || /^\/api\/agent-runs\/[^/]+\/start$/.test(pathname)
        || /^\/(?:assemblyai|api\/(?:assemblyai-upload|transcribe|codex\/turn))(?:\/|$)/.test(pathname)
      );
      if (invokesProvider) providerAttempts.add(pathname);
      if (/^\/upload(?:\/|$)|^\/api\/(?:normalize-media|extract-frames)$/.test(pathname)) localMediaRequests.add(`${method}:${pathname}`);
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
  captureFailure = () => screenshot('preview-dock-failure.png');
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
  const initialLocale=await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('cc.locale', 'en'); } catch {}" });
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
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:initialLocale.identifier});
  report('Actual new project control opened editor on current main');

  // Exercise the real first-edit action through the editor's empty preview
  // file picker. The only uploaded fixture is a tiny synthetic silent clip,
  // created with the runner's existing FFmpeg; no downloads or paid models.
  execFileSync(ffmpegPath, ['-version'], { timeout: 5000, stdio: 'ignore' });
  const fixture = join(profile, 'dashboard-smoke-silent-teal.mp4');
  execFileSync(ffmpegPath, [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'color=c=0x2bc8ad:s=320x180:r=30:d=2',
    '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', fixture,
  ], { timeout: 20000, stdio: 'pipe' });
  const probe = JSON.parse(execFileSync(ffprobePath, [
    '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,duration',
    '-of', 'json', fixture,
  ], { timeout: 5000, encoding: 'utf8' }));
  assert.equal(probe.streams.length, 1, 'fixture contains exactly one video stream (silent)');
  assert.equal(probe.streams[0].codec_type, 'video');
  assert.equal(probe.streams[0].codec_name, 'h264');
  report('Synthetic fixture: silent H.264 320×180 30fps, 2 seconds');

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
  async function samplePreview() {
    const point = await evaluate(`(() => {
      const rect = document.querySelector('.cc-preview-canvas')?.getBoundingClientRect();
      const stage = document.querySelector('.cc-preview-stage')?.getBoundingClientRect();
      if (!rect || !stage) return null;
      const left=Math.max(0,rect.left,stage.left), right=Math.min(innerWidth,rect.right,stage.right);
      const top=Math.max(0,rect.top,stage.top), bottom=Math.min(innerHeight,rect.bottom,stage.bottom);
      if (right-left < 24 || bottom-top < 24) return null;
      return {x:Math.floor((left+right)/2)-6,y:Math.floor((top+bottom)/2)-6};
    })()`);
    if (!point) return null;
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, fromSurface: true });
    const png = Buffer.from(shot.data, 'base64');
    const pixel = execFileSync(ffmpegPath, [
      '-hide_banner','-loglevel','error','-i','pipe:0',
      '-vf', `crop=12:12:${point.x}:${point.y},scale=1:1,format=rgb24`,
      '-frames:v','1','-f','rawvideo','pipe:1',
    ], { input: png, timeout: 8000 });
    const [r,g,b] = pixel;
    return {png, rgb:[r,g,b], teal:r < 100 && g > 130 && b > 100 && g > b};
  }
  // A real selected video must have a docked or stacked inspector that never
  // intersects the stage. test screen pixels, not a mock layout or hidden canvas.
  if (!await evaluate("!!document.querySelector('.cc-inspector')")) {
    await click('[data-timeline-clip][data-clip-kind="video"]');
  }
  async function measure(expanded,language,label) {
    const geometry = await eventually(async () => {
      const g=await evaluate(`(() => {
        const layout=document.querySelector('.cc-preview-workspace-layout');
        const stage=document.querySelector('.cc-preview-stage');
        const canvas=document.querySelector('.cc-preview-canvas');
        const inspector=document.querySelector('.cc-inspector');
        if(!layout||!stage||!canvas)return null;
        const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
        const c=rect(canvas), center={x:c.left+c.width/2,y:c.top+c.height/2};
        const stack=document.elementsFromPoint(center.x,center.y);
        return {layout:rect(layout),workspace:rect(layout.parentElement),preview:rect(layout.firstElementChild),stage:rect(stage),
          canvas:c,decoded: [...canvas.querySelectorAll('canvas,video')].map(e=>({tag:e.tagName,rect:rect(e)})),inspector:rect(inspector),position:inspector?getComputedStyle(inspector).position:null,
          header:rect(inspector?.querySelector('.cc-insp-header')),body:rect(inspector?.querySelector('.cc-insp-body')),
          overlay:stack.some(e=>e.closest('.cc-inspector')!==null),
          previewHit:!!stack[0]?.closest('.cc-preview-stage'),dir:document.documentElement.dir,lang:document.documentElement.lang};
      })()`);
      if(!g || !!g.inspector!==expanded || g.lang!==language)return null;
      const eps=2;
      assert.ok(g.canvas.width>24 && g.canvas.height>24, 'canvas remains usable');
      assert.ok(Math.abs(g.canvas.width/g.canvas.height-16/9)<0.03,'wait for fitted 16:9 composition size');
      assert.ok(g.canvas.left>=g.stage.left-eps && g.canvas.right<=g.stage.right+eps && g.canvas.top>=g.stage.top-eps && g.canvas.bottom<=g.stage.bottom+eps, 'canvas stays within stage: '+JSON.stringify(g));
      assert.ok(g.decoded.some(({rect:r})=>r.left>=g.canvas.left-eps && r.right<=g.canvas.right+eps &&
        r.top>=g.canvas.top-eps && r.bottom<=g.canvas.bottom+eps &&
        Math.abs(r.width-g.canvas.width)<=eps && Math.abs(r.height-g.canvas.height)<=eps),
        'decoded media surface must fill its visible wrapper, not be displaced offscreen: '+JSON.stringify(g));
      assert.equal(g.overlay,false,'no inspector at canvas center');assert.equal(g.previewHit,true,'center topmost belongs to preview');
      assert.equal(g.dir,language==='ar'?'rtl':'ltr');
      if(expanded) {
        assert.equal(g.position,'relative');
        const stacked = g.workspace.width<=480;
        if(stacked) {
          assert.ok(g.inspector.top>=g.preview.bottom-eps,'inspector below preview');
          assert.ok(g.inspector.width>=g.workspace.width-eps,'stack spans workspace');
        } else {
          assert.ok(language==='ar'?g.inspector.right<=g.preview.left+eps:g.inspector.left>=g.preview.right-eps,'logical side dock without overlap');
          if(g.workspace.width>720) assert.ok(Math.abs(g.inspector.width-320)<=eps,'desktop dock remains 320px');
        }
        assert.ok(g.body.height>30,'inspector body remains scrollable');
      } else {
        assert.ok(Math.abs(g.preview.width-g.layout.width)<=eps && Math.abs(g.preview.height-g.layout.height)<=eps,'collapsed inspector releases all space');
      }
      return g;
    },label+' geometry',20000);
    report(label+' geometry: '+JSON.stringify({workspace:[geometry.workspace.width,geometry.workspace.height],preview:[geometry.preview.width,geometry.preview.height],canvas:[geometry.canvas.width,geometry.canvas.height],decoded:geometry.decoded,inspector:geometry.inspector?[geometry.inspector.width,geometry.inspector.height]:null,centerVisible:geometry.previewHit,dir:geometry.dir}));
    const rendered=await eventually(async()=>{
      const frame=await samplePreview();return frame?.teal?frame:null;
    },label+' visible teal pixels',45000);
    await writeFile(join(artifact,label+'.png'),rendered.png);
    report(label+' visible pixel RGB '+rendered.rgb.join(','));
    return geometry;
  }
  const initial=await measure(true,'en','1280-en-dock');
  await click('.cc-inspector .cc-insp-header');
  const collapsed=await measure(false,'en','1280-en-collapsed');
  assert.ok(collapsed.preview.width>initial.preview.width+100,'collapsing dock releases significant preview width');
  await click('.cc-preview-header button[title="Expand properties"]');
  await measure(true,'en','1280-en-expanded-again');
  await viewport(1920,900);
  await measure(true,'en','1920-en-desktop');
  await viewport(950,800);
  const stack=await measure(true,'en','950-en-stack');
  await click('.cc-inspector .cc-insp-header');
  const stackCollapsed=await measure(false,'en','950-en-collapsed');
  assert.ok(stackCollapsed.preview.height>stack.preview.height+50,'collapsing stack releases significant vertical space');
  await click('.cc-preview-header button[title="Expand properties"]');
  await measure(true,'en','950-en-expanded-again');
  assert.equal(await evaluate(`(() => {
    const select=[...document.querySelectorAll('select')].find(node=>[...node.options].some(option=>option.value==='ar'));
    if(!select)return false;
    select.value='ar';select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));return true;
  })()`),true,'actual editor language selector');
  await measure(true,'ar','950-ar-live-switch');
  const liveBefore=await evaluate("document.querySelector('.cc-timeline-timecode')?.textContent?.trim()");
  await click('.cc-timeline-transport button');
  await delay(500);
  const liveAfter=await evaluate("document.querySelector('.cc-timeline-timecode')?.textContent?.trim()");
  const livePlay=await samplePreview();
  if(livePlay)await writeFile(join(artifact,'950-ar-live-switch-playing.png'),livePlay.png);
  assert.notEqual(liveBefore,liveAfter,'Arabic Play advances');
  assert.ok(livePlay?.teal,'Arabic Play retains visible teal after live switch');
  report('Live switch Play: '+liveBefore+' -> '+liveAfter+'; RGB '+livePlay.rgb.join(','));
  // A clean page load in the selected Arabic locale is a separate acceptance
  // path, not a claim that the in-place locale switch worked.
  await delay(2000);
  const marker=await send('Page.addScriptToEvaluateOnNewDocument',{source:"window.__occDockReload=true"});
  await send('Page.reload',{ignoreCache:true});
  await eventually(()=>evaluate("window.__occDockReload === true && document.documentElement.lang==='ar' && !!document.querySelector('[data-timeline-clip][data-clip-kind=video]')"),'fresh Arabic document and persisted clip');
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:marker.identifier});
  if(!await evaluate("!!document.querySelector('.cc-inspector')"))await click('[data-timeline-clip][data-clip-kind="video"]');
  await measure(true,'ar','950-ar-fresh-reload');
  await click('.cc-inspector .cc-insp-header');
  await measure(false,'ar','950-ar-collapsed');
  await click('.cc-preview-header button[title="توسيع الخصائص"]');
  await measure(true,'ar','950-ar-expanded-again');
  await viewport(1280,800);
  await measure(true,'ar','1280-ar-dock');
  const timecode=()=>evaluate("document.querySelector('.cc-timeline-timecode')?.textContent?.trim()");
  const before=await timecode();
  await click('.cc-timeline-transport button');
  const progressed=await eventually(async()=>{
    const after=await timecode();const s=await samplePreview();return after!==before&&s?.teal?{after,s}:null;
  },'actual Play progresses with visible teal',10000);
  await writeFile(join(artifact,'1280-ar-playing.png'),progressed.s.png);
  report('Actual Play: '+before+' -> '+progressed.after+'; RGB '+progressed.s.rgb.join(','));
  assert.equal(providerAttempts.size,0,'no known AI/provider invocation attempted');
  assert.equal(await evaluate("document.querySelectorAll('[data-timeline-clip][data-clip-kind=video]').length"),1);
  report('PASS visible silent clip pixels on EN and fresh AR project; inspector dock/stack geometry, collapse, resize and Play. Live switch, fresh reload and actual Play all verified.');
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
