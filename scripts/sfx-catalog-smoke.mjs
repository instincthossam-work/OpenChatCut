// Real Chrome smoke (optional PR job); all browser requests except loopback are blocked.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:5199';
const artifact = process.env.SFX_QA_ARTIFACT_DIR ?? 'sfx-qa-artifacts';
const chromePath = process.env.SFX_QA_CHROME ?? 'google-chrome';
const profile = await mkdtemp(join(tmpdir(), 'openchatcut-sfx-qa-browser-'));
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
  const mediaAttempts=new Set();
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
      const path=url.startsWith(origin+'/')?new URL(url).pathname:'';
      const media=/^\/(?:sound-effects|generate)(?:\/|$)/.test(path) || (event.params.request.method==='POST'&&/^\/(?:upload|api\/agent-runs|api\/transcribe)(?:\/|$)/.test(path));
      if(media)mediaAttempts.add(path);
      const local = !media && (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:'));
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
  captureFailure = () => screenshot('sfx-failure.png');
  observeFailure = () => evaluate(`(() => ({stored: localStorage.getItem('cc.locale'), lang:document.documentElement.lang, dir:document.documentElement.dir, route:location.hash, mode:document.querySelector('.cc-timeline-mode-status')?.textContent, ready:document.readyState}))()`);
  async function click(selector) {
    const point = await evaluate(`(() => {const node = document.querySelector(${JSON.stringify(selector)}); if (!node || node.disabled) throw Error('button unavailable'); const r = node.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  }
  const initial=await send('Page.addScriptToEvaluateOnNewDocument',{source:"try{localStorage.setItem('cc.locale','en');localStorage.setItem('cc.autoTranscribeIngest','off')}catch{}"});
  await viewport(1440,900);
  await send('Page.navigate',{url:origin+'/'});
  await eventually(()=>evaluate("!!document.querySelector('button[title=\"New Project\"]')"),'actual dashboard create');
  await click('button[title="New Project"]');
  await eventually(()=>evaluate("!!document.querySelector('.cc-main-tabs')"),'actual editor');
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:initial.identifier});
  async function clickText(selector,text){
    assert.equal(await evaluate(`(() => {const n=[...document.querySelectorAll(${JSON.stringify(selector)})].find(e=>e.textContent.trim()===${JSON.stringify(text)});if(!n)return false;n.scrollIntoView({block:'nearest',inline:'nearest'});n.setAttribute('data-qa-sfx','true');return true})()`),true,'actual '+text+' control');
    await click('[data-qa-sfx=true]');await evaluate("document.querySelector('[data-qa-sfx=true]')?.removeAttribute('data-qa-sfx')");
  }
  await clickText('.cc-main-tabs button','Library');
  await clickText('.cc-library-panel button','Sound Effects');
  await eventually(()=>evaluate("!!document.querySelector('.cc-sfx-sources summary')"),'actual SFX catalog panel');
  await click('.cc-sfx-sources summary');
  const sources=await evaluate(`[...document.querySelectorAll('.cc-sfx-sources > ul li a')].map(a=>({name:a.textContent,href:a.href}))`);
  assert.equal(sources.length,6);assert.ok(sources.every(s=>s.href.startsWith('https://freesound.org/people/')));
  assert.equal(await evaluate("document.querySelectorAll('.cc-sfx-sources audio').length"),0,'metadata sources have no playable audio elements');
  await screenshot('sfx-en-metadata.png');
  report('Actual Library → Sound Effects source panel: 6 source links, no audio elements');
  const manifest=join(profile,'fixture-sfx-index.json');
  await writeFile(manifest,JSON.stringify({format:'openchatcut-sfx-pack@1',entries:[{kind:'sfx',title:'Integrity-only fixture',creator:'Fixture author',sourceUrl:'https://example.org/sfx',license:'CC0-1.0',licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/',filename:'fixture.wav',sha256:'0'.repeat(64)}]}));
  const dummy=join(profile,'fixture.wav');await writeFile(dummy,'Integrity fixture only — not playable audio');
  chooser=null;
  await clickText('.cc-sfx-pack button','Open SFX pack index (.json)');
  await eventually(()=>chooser,'actual JSON picker',10000);
  await send('DOM.setFileInputFiles',{files:[manifest],backendNodeId:chooser.backendNodeId});
  await eventually(()=>evaluate("document.querySelector('.cc-sfx-pack [role=status]')?.textContent.includes('Pack index loaded')"),'metadata loaded');
  report('Actual local JSON chooser loaded metadata, no audio imported');
  chooser=null;
  await clickText('.cc-sfx-pack button','Choose local audio files in the index');
  await eventually(()=>chooser,'actual local audio picker',10000);
  await send('DOM.setFileInputFiles',{files:[dummy],backendNodeId:chooser.backendNodeId});
  await eventually(()=>evaluate("document.querySelector('.cc-sfx-pack').textContent.includes('fixture.wav')"),'local fixture listed');
  await evaluate("document.querySelector('.cc-sfx-ack input').scrollIntoView({block:'nearest'})");await click('.cc-sfx-ack input');
  await clickText('.cc-sfx-pack button','Verify and import to My Media');
  await eventually(()=>evaluate("document.querySelector('.cc-sfx-pack [role=status]')?.textContent.includes('No audio imported')"),'bad SHA blocked before ingest');
  await screenshot('sfx-en-integrity-rejection.png');
  report('Invalid hash rejected by actual SFX entrypoint before upload; dummy fixture never decoded or played');
  assert.equal(mediaAttempts.size,0,'no sound preview, upload, provider invocation');
  assert.equal(await evaluate("document.querySelectorAll('[data-timeline-clip]').length"),0,'empty timeline remains empty');
  assert.equal(await evaluate(`(() => {const s=[...document.querySelectorAll('header select')].find(e=>[...e.options].some(o=>o.value==='ar'));if(!s)return false;s.value='ar';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`),true);
  await eventually(()=>evaluate("document.documentElement.lang==='ar' && document.documentElement.dir==='rtl' && document.querySelector('.cc-sfx-sources summary')?.textContent.includes('مصادر المؤثرات')"),'Arabic source panel');
  assert.equal(await evaluate("document.querySelectorAll('.cc-sfx-sources > ul li a').length"),6);
  await screenshot('sfx-ar-metadata.png');
  report('PASS bilingual metadata panel, actual index and local file selection, fail-closed hash rejection; no audio requested or uploaded. Positive adapter path mocked in unit verify.');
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
