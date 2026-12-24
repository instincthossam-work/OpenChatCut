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


  async function banner(label, expectedExpanded) {
    const b=await eventually(()=>evaluate('(() => {const b=document.querySelector(".cc-chat-capability-compact");if(!b)return null;const d=b.querySelector(".cc-capability-disclosure"),x=b.querySelector(".cc-capability-compact-details"),r=b.getBoundingClientRect();return {height:r.height,width:r.width,dir:document.documentElement.dir,title:b.querySelector("strong")?.textContent,help:b.querySelector(".cc-capability-compact-copy span")?.textContent,expanded:d.getAttribute("aria-expanded")==="true",hidden:x.hidden,details:x.textContent?.trim(),settings:b.querySelector(".cc-capability-setup")?.textContent};})()'),label+' banner');
    assert.equal(b.expanded,expectedExpanded);
    assert.equal(b.hidden,!expectedExpanded);
    assert.ok(b.details.length>45,'all missing tool names remain available');
    assert.ok(b.width>100&&b.height>0);
    report(label+' '+JSON.stringify(b)); return b;
  }
  const en=await banner('EN collapsed',false);
  assert.match(en.title,/AI tools need setup/);
  assert.match(en.help,/edit manually/);
  assert.ok(en.height<105,'compact notice must not dominate working space');
  await screenshot('capability-en-collapsed.png');
  await click('.cc-capability-disclosure');
  const enExpanded=await banner('EN expanded',true);
  assert.ok(enExpanded.height>en.height+15,'details expand only on demand');
  await screenshot('capability-en-expanded.png');
  // Keyboard Space should activate native button, not the editor playback.
  await evaluate("document.querySelector('.cc-capability-disclosure').focus()");
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',text:' ',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});
  await banner('EN keyboard collapsed',false);
  await click('.cc-capability-setup');
  await eventually(()=>evaluate('(() => {const h=[...document.querySelectorAll("header b")].find(n=>/Settings.*API/i.test(n.textContent));return !!h;})()'),'actual settings opens',15000);
  await screenshot('capability-settings.png');
  assert.equal(await evaluate('(() => {const h=[...document.querySelectorAll("header b")].find(n=>/Settings.*API/i.test(n.textContent));const b=h?.closest("header")?.querySelector("button[title=Close]");if(!b)return false;b.setAttribute("data-dot-settings-close","true");return true;})()'),true,'actual close control');
  await click('[data-dot-settings-close]');
  await eventually(()=>evaluate('![...document.querySelectorAll("header b")].some(n=>/Settings.*API/i.test(n.textContent))'),'settings closed unchanged',10000);
  assert.equal(await evaluate('(() => {const sel=[...document.querySelectorAll("header select")].find(x=>[...x.options].some(o=>o.value==="ar"));if(!sel)return false;sel.value="ar";sel.dispatchEvent(new Event("input",{bubbles:true}));sel.dispatchEvent(new Event("change",{bubbles:true}));return true})()'),true,'actual locale selector');
  await eventually(()=>evaluate('document.documentElement.dir==="rtl"'),'AR UI RTL',15000);
  await viewport(950,800);
  const ar=await banner('AR 950 collapsed',false);
  assert.equal(ar.dir,'rtl');
  assert.ok(ar.title.includes('أدوات الذكاء'));
  assert.ok(ar.help.includes('التحرير اليدوي'));
  assert.ok(ar.height<120,'Arabic notice remains compact at 950');
  await screenshot('capability-ar-collapsed.png');
  await click('.cc-capability-disclosure');
  const arExpanded=await banner('AR 950 expanded',true);
  assert.ok(arExpanded.height>ar.height+15);
  await screenshot('capability-ar-expanded.png');
  await click('.cc-chat-capability-compact .cc-chat-capability-banner-close');
  await eventually(()=>evaluate('!document.querySelector(".cc-chat-capability-compact")'),'dismiss hides banner',10000);
  // Local edit route is still present with no model/service configured.
  await eventually(()=>evaluate('!!document.querySelector(".cc-preview-empty:not(:disabled)")'),'local media picker remains usable',10000);
  chooser=null;
  await click('.cc-preview-empty');
  await eventually(()=>chooser,'native media picker after dismiss',10000);
  assert.ok(chooser.backendNodeId);
  await send('DOM.setFileInputFiles',{files:[],backendNodeId:chooser.backendNodeId});
  await screenshot('capability-ar-dismissed.png');
  assert.equal(providerAttempts.size,0,'no known provider invocation');
  report('PASS compact notice EN/AR, expand/collapse native keyboard, settings open/close, dismiss and actual local edit chooser; no file imported or model used');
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
