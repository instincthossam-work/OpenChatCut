// Real Chrome smoke (optional PR job); all browser requests except loopback are blocked.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:5199';
const artifact = process.env.DASHBOARD_ARTIFACT_DIR ?? 'dashboard-ux-artifacts';
const chromePath = process.env.DASHBOARD_CHROME ?? 'google-chrome';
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
    } else if (event.method === 'Fetch.requestPaused') {
      const url = event.params.request.url;
      const local = url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:');
      if (!local) {
        try { blocked.add(new URL(url).origin); } catch { blocked.add('non-loopback'); }
      }
      void send(local ? 'Fetch.continueRequest' : 'Fetch.failRequest', {
        requestId: event.params.requestId, ...(local ? {} : { errorReason: 'BlockedByClient' }),
      }).catch(() => undefined);
    } else if (event.method === 'Page.fileChooserOpened') {
      chooser = event.params;
    }
  });
  await send('Page.enable');
  await send('DOM.enable');
  await send('Runtime.enable');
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
  observeFailure = () => evaluate(`(() => ({stored: localStorage.getItem('cc.locale'), lang:document.documentElement.lang, dir:document.documentElement.dir, route:location.hash, title:document.querySelector('.cc-dashboard-quickstart h2')?.textContent, ready:document.readyState}))()`);
  async function click(selector) {
    const point = await evaluate(`(() => {const node = document.querySelector(${JSON.stringify(selector)}); if (!node || node.disabled) throw Error('button unavailable'); const r = node.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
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

  // Force language via the project's actual persisted locale setting before
  // application code runs, without modifying or bypassing its project store.
  const initial = await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('cc.locale', 'en'); } catch {}" });
  await viewport(1280, 800);
  await send('Page.navigate', { url: origin + '/' });
  const en = await heroState('en', 'Start a video project');
  assert.deepEqual(en.bounds.map((b) => b.text), ['New Project', 'Open saved project (.ccproj)']);
  // ProjectName renders each persisted project's name in its own isolated BDI.
  // No project-store reset or mock: observe the actual dashboard cards.
  const projectNames = () => evaluate("Array.from(document.querySelectorAll('.cc-dashboard main div[dir=auto] > bdi'), node => node.textContent.trim())");
  const seedNames = await eventually(async () => {
    const names = await projectNames();
    return names.length > 0 ? names : null;
  }, 'fresh demo visible');
  assert.deepEqual(seedNames, ['Example project'], 'fresh workspace has exactly one seeded project');
  report(`Fresh seeded workspace: ${seedNames.length} project`);
  await screenshot('dashboard-en.png');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: initial.identifier });
  // Exercise the actual dashboard locale control in-place, then reload
  // the same persisted workspace to reproduce the prior duplicate-demo bug.
  // The select dispatches the same input/change events as browser automation.
  assert.equal(await evaluate(`(() => {
    const select = [...document.querySelectorAll('header select')].find(node => [...node.options].some(option => option.value === 'ar'));
    if (!select) return false;
    select.value = 'ar';
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`), true, 'real language selector with Arabic option');
  await eventually(() => evaluate("localStorage.getItem('cc.locale') === 'ar'"), 'persisted locale from selector', 10_000);
  report('Locale changed via the actual dashboard control; preference stored: ar');
  const ar = await heroState('ar', 'ابدأ مشروع فيديو');
  assert.deepEqual(ar.bounds.map((b) => b.text), ['مشروع جديد', 'افتح مشروعًا محفوظًا (.ccproj)']);
  await screenshot('dashboard-ar.png');
  // Page.reload resolves before the previous document is necessarily gone.
  // A harmless new-document marker prevents observing stale old cards while
  // the actual Arabic application is still booting.
  const marker = await send('Page.addScriptToEvaluateOnNewDocument', { source: "window.__occIntegratedQAReload = true" });
  await send('Page.reload', { ignoreCache: true });
  const afterReloadNames = await eventually(async () => {
    const ready = await evaluate("window.__occIntegratedQAReload === true && document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl' && document.readyState === 'complete'");
    if (!ready) return null;
    const names = await projectNames();
    return names.length > 0 ? names : null;
  }, 'new Arabic document and persisted projects visible after reload');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier:marker.identifier });
  await delay(1000);
  const settledNames = await projectNames();
  await screenshot('dashboard-ar-after-reload.png');
  report(`Arabic reload project count: ${afterReloadNames.length}, settled: ${settledNames.length}`);
  assert.deepEqual(afterReloadNames, seedNames, 'no duplicate seeded example on reload');
  assert.deepEqual(settledNames, seedNames, 'project count remains one after reload settles');
  const reloadAr = await heroState('ar', 'ابدأ مشروع فيديو');
  assert.deepEqual(reloadAr.bounds.map(b => b.text), ar.bounds.map(b => b.text));
  report('Arabic reload preserved one seeded project and visible hero');
  await viewport(650, 800);
  const compact = await heroState('ar', 'ابدأ مشروع فيديو');
  assert.equal(compact.artVisible, false);
  await screenshot('dashboard-ar-compact.png');
  await viewport(1280, 800);

  // Genuine pointer input must open the real shared project-import chooser.
  await click('.cc-dashboard-secondary');
  await eventually(() => chooser, 'import file chooser', 10_000);
  assert.ok(chooser.backendNodeId, 'chooser must target actual input');
  const fileInput = await send('DOM.describeNode', { backendNodeId: chooser.backendNodeId });
  assert.equal(fileInput.node.nodeName, 'INPUT');
  const attrs = fileInput.node.attributes ?? [];
  assert.ok(attrs.includes('file') && attrs.some(value => value.includes('.ccproj')), 'chooser targets project file input');
  // Cancel without selecting an unrelated file; this proves the chooser
  // wiring, not import-package decoding (covered by project transfer tests).
  await send('DOM.setFileInputFiles', { files: [], backendNodeId: chooser.backendNodeId });
  report('Import action opened real .ccproj chooser; canceled without importing');

  await click('.cc-dashboard-primary');
  await eventually(async () => evaluate("location.hash.startsWith('#/editor/') && !!document.querySelector('.cc-topbar') && !document.querySelector('.cc-dashboard-quickstart')"), 'Create project enters editor');
  report('Create action entered an actual new empty editor route');

  // The integrated editor CTA is a real native button, not a decorative tile.
  const firstEdit = await eventually(() => evaluate(`(() => {
    const button = document.querySelector('.cc-preview-empty--first-edit');
    if (!button || button.disabled) return null;
    const box = button.getBoundingClientRect();
    const help = document.getElementById(button.getAttribute('aria-describedby'))?.textContent?.trim();
    return {label:button.getAttribute('aria-label'), help, type:button.type, tabIndex:button.tabIndex,
      busy:button.getAttribute('aria-busy'), x:box.x,y:box.y,w:box.width,h:box.height};
  })()`), 'new first-video CTA in actual editor');
  assert.equal(firstEdit.label, 'أضف أول فيديو');
  assert.equal(firstEdit.help, 'اختار فيديو أو صورة أو ملف صوتي، أو اسحبه هنا.');
  assert.equal(firstEdit.type, 'button');
  assert.equal(firstEdit.tabIndex, 0);
  assert.equal(firstEdit.busy, 'false');
  assert.ok(firstEdit.w >= 44 && firstEdit.h >= 44 && firstEdit.x >= 0 && firstEdit.x + firstEdit.w <= 1280);
  await screenshot('dashboard-created-editor.png');
  report('New Arabic first-video CTA visible, focusable and described');

  async function assertEditorChooser(label) {
    await eventually(() => chooser, label, 10000);
    assert.ok(chooser.backendNodeId);
    const input = await send('DOM.describeNode', { backendNodeId: chooser.backendNodeId });
    assert.equal(input.node.nodeName, 'INPUT');
    const pairs = input.node.attributes ?? [];
    const attrs = Object.fromEntries(Array.from({length:pairs.length/2},(_,i)=>[pairs[2*i],pairs[2*i+1]]));
    assert.equal(attrs.type, 'file');
    assert.equal(attrs.accept, 'video/*,image/*,audio/*');
    assert.ok('multiple' in attrs);
    await send('DOM.setFileInputFiles', { files: [], backendNodeId: chooser.backendNodeId });
    report(`${label}: actual video/image/audio picker opened and canceled without a file`);
  }

  chooser = null;
  await click('.cc-preview-empty--first-edit');
  await assertEditorChooser('Pointer first-video CTA');
  chooser = null;
  // Focus the verified native tabbable button, then send standard browser
  // Space down/up events (with text on keyDown). Observe trust, target and
  // preventDefault after dispatch to distinguish shortcut interception.
  assert.equal(await evaluate(`(() => {
    window.__occQAKeyEvents=[];
    for (const type of ['keydown','keyup','click']) window.addEventListener(type, event => {
      if (event.target instanceof Element && event.target.closest('.cc-preview-empty--first-edit')) {
        setTimeout(() => window.__occQAKeyEvents.push({type,key:event.key??null, trusted:event.isTrusted, prevented:event.defaultPrevented}),0);
      }
    }, true);
    const button=document.querySelector('.cc-preview-empty--first-edit');
    button.focus();
    return document.activeElement === button;
  })()`), true);
  await send('Input.dispatchKeyEvent', { type:'keyDown', key:' ', code:'Space', text:' ', unmodifiedText:' ', windowsVirtualKeyCode:32, nativeVirtualKeyCode:32 });
  await send('Input.dispatchKeyEvent', { type:'keyUp', key:' ', code:'Space', windowsVirtualKeyCode:32, nativeVirtualKeyCode:32 });
  try {
    await assertEditorChooser('Keyboard Space first-video CTA');
  } finally {
    report(`Keyboard event observation: ${JSON.stringify(await evaluate('window.__occQAKeyEvents'))}`);
  }
  assert.equal(await evaluate("document.querySelectorAll('[data-timeline-clip]').length"), 0, 'no media imported during picker checks');
  report(`Blocked external browser origins: ${blocked.size}`);
  report('PASS integrated dashboard + duplicate reload + first-video chooser QA ONLY (no media import/play)');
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
