// Real Chrome smoke (optional PR job); all browser requests except loopback are blocked.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
  captureFailure = () => screenshot('dashboard-failure.png');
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

  await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('cc.locale', 'en'); } catch {}" });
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
  report(`Browser decode capability: ${JSON.stringify(await evaluate(`(async () => {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    const supported = typeof VideoDecoder !== 'undefined' ? await VideoDecoder.isConfigSupported({codec:'avc1.64000d',codedWidth:320,codedHeight:180}).catch(() => ({supported:null})) : {supported:false};
    return {webgl2: Boolean(gl),renderer,h264WebCodecs:supported.supported};
  })()`))}`);

  // Confirm real visible decoded pixels, not just a mounted canvas or
  // placeholder clip. The expected teal is distinctive from the dark UI.
  // Headless PNG screenshots are 1280×800 device pixels at scale 1.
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
  // Compare the exact source passed to the BrowserVideo path, not an arbitrary upload.
  async function nativeProbe() {
    const stats = await eventually(() => evaluate("globalThis.__dotRenderQa ?? null"), 'instrumented BrowserVideo source', 15000);
    const originOnly = new URL(stats.src, origin);
    assert.equal(originOnly.origin, origin, 'only a local synthetic source');
    assert.ok(originOnly.pathname.startsWith('/media/'), 'only the synthetic media route');
    report('Exact resolved Player source + frame callbacks before native A/B: ' + JSON.stringify(stats));
    report('Canvas and overlay geometry: '+JSON.stringify(await evaluate(`(() => {const c=document.querySelector('.cc-preview-canvas canvas'); if(!c) return null;const r=c.getBoundingClientRect();const describe=e=>{const z=getComputedStyle(e),b=e.getBoundingClientRect();return {tag:e.tagName,className:typeof e.className==='string'?e.className:'',x:b.x,y:b.y,width:b.width,height:b.height,opacity:z.opacity,visibility:z.visibility,display:z.display,zIndex:z.zIndex,background:z.backgroundColor,transform:z.transform}};return {canvas:describe(c),stack:document.elementsFromPoint(r.x+r.width/2,r.y+r.height/2).slice(0,9).map(describe)}})()`)));

    const result = await evaluate(`(async () => {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.style.cssText = 'position:fixed;left:-10000px;top:0;width:320px;height:180px;';
      document.body.append(video);
      try {
        const outcome = await new Promise(resolve => {
          const timer = setTimeout(() => resolve({outcome:'timeout'}), 12000);
          const finish = (outcome) => {clearTimeout(timer); resolve({outcome});};
          video.addEventListener('loadeddata', () => finish('loadeddata'), {once:true});
          video.addEventListener('error', () => finish('error'), {once:true});
          video.src = ${JSON.stringify(originOnly.href)};
          video.load();
        });
        let rgb = null;
        if (video.readyState >= 2 && video.videoWidth > 0) {
          const canvas = document.createElement('canvas');canvas.width=1;canvas.height=1;
          const ctx=canvas.getContext('2d'); ctx.drawImage(video,0,0,1,1);
          rgb=Array.from(ctx.getImageData(0,0,1,1).data).slice(0,3);
        }
        return {...outcome, readyState:video.readyState, width:video.videoWidth,height:video.videoHeight,error:video.error?.code ?? null,rgb};
      } finally {video.removeAttribute('src');video.load();video.remove();}
    })()`);
    report('Native video on exact same source: '+JSON.stringify(result));
    report('Player diagnostic callbacks after native A/B: '+JSON.stringify(await evaluate("globalThis.__dotRenderQa ?? null")));
    report('Loopback media responses: '+JSON.stringify([...mediaResponses]));
    return result;
  }
  let rendered;
  try {
    rendered = await eventually(async () => {
      const sample = await samplePreview();
      return sample?.teal ? sample : null;
    }, 'visible teal pixels in decoded editor preview', 60000);
  } catch (initialFailure) {
    try { await nativeProbe(); } catch (probeError) { report('Native A/B probe unavailable: '+probeError.message); }
    // Preserve the initial-frame failure. A bounded actual Play/seek
    // diagnostic must not turn it into a green test by hiding the problem.
    const initial = await samplePreview().catch(() => null);
    if (initial) await writeFile(join(artifact, 'dashboard-initial-black.png'), initial.png);
    report(`Initial preview failure: ${initialFailure.message}; RGB=${initial?.rgb?.join(',') ?? 'unavailable'}`);
    const timecode = () => evaluate("document.querySelector('.cc-timeline-timecode')?.textContent?.trim()");
    let playbackTeal = false;
    let seekTeal = false;
    try {
      const before = await timecode();
      await click('.cc-timeline-transport button');
      let observed = before;
      const until = Date.now() + 5000;
      let latest;
      while (Date.now() < until) {
        observed = await timecode();
        latest = await samplePreview();
        if (latest?.teal) { playbackTeal = true; break; }
        await delay(150);
      }
      if (latest) await writeFile(join(artifact, 'dashboard-playback-diagnostic.png'), latest.png);
      assert.notEqual(observed, before, 'actual Play control progressed the transport timecode');
      report(`Actual Play: ${before} -> ${observed}; teal=${playbackTeal}; RGB=${latest?.rgb?.join(',') ?? 'unavailable'}`);
      report('Callback samples after Play: '+JSON.stringify(await evaluate("globalThis.__dotRenderQa ?? null")));
    } catch (playError) {
      report(`Play diagnostic could not complete: ${playError.message}`);
    }
    try {
      // Wait for the two-second clip to finish before clicking ruler.
      await delay(2300);
      const point = await evaluate(`(() => {
        const clip = document.querySelector('[data-timeline-clip][data-clip-kind="video"]')?.getBoundingClientRect();
        const ruler = document.querySelector('.cc-timeline-ruler')?.getBoundingClientRect();
        if (!clip || !ruler) return null;
        return {x:clip.left+clip.width/2,y:ruler.top+ruler.height/2};
      })()`);
      assert.ok(point, 'actual ruler and clip midpoint coordinates');
      await clickPoint(point);
      const soughtAt = await eventually(async () => {
        const value = await timecode();
        return /^00:0[01]\./.test(value ?? '') && !value?.startsWith('00:00.00') ? value : null;
      }, 'actual ruler seek within clip', 5000);
      report(`Actual ruler seek: ${soughtAt}`);
      let seekSample;
      const seekDeadline = Date.now() + 15000;
      while (Date.now() < seekDeadline) {
        seekSample = await samplePreview();
        if (seekSample?.teal) { seekTeal = true; break; }
        await delay(250);
      }
      if (seekSample) await writeFile(join(artifact, 'dashboard-seek-diagnostic.png'), seekSample.png);
      report(`Seek preview teal=${seekTeal}; RGB=${seekSample?.rgb?.join(',') ?? 'unavailable'}`);
    } catch (diagnosticError) {
      report(`Seek diagnostic could not complete: ${diagnosticError.message}`);
    }
    throw new Error(`Initial visible preview failed (playback teal=${playbackTeal}, seek teal=${seekTeal}); not a passing first-edit smoke`);
  }
  await nativeProbe();
  await writeFile(join(artifact, 'dashboard-first-edit.png'), rendered.png);
  report(`Preview decoded the synthetic video: center RGB ${rendered.rgb.join(',')}`);
  assert.equal(providerAttempts.size, 0, 'no known AI/provider invocation attempted while rendering');
  report(`Local media response status: ${[...mediaResponses].slice(-8).join(', ')}`);
  report('PASS actual silent video import through the editor preview picker');
  report(`Blocked external browser origins: ${blocked.size}`);
  report('PASS dashboard browser smoke');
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
