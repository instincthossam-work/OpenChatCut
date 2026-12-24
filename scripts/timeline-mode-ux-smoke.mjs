// Real Chrome smoke (optional PR job); all browser requests except loopback are blocked.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:5199';
const artifact = process.env.TIMELINE_ARTIFACT_DIR ?? 'timeline-ux-artifacts';
const chromePath = process.env.TIMELINE_CHROME ?? 'google-chrome';
const profile = await mkdtemp(join(tmpdir(), 'openchatcut-timeline-browser-'));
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
  captureFailure = () => screenshot('timeline-failure.png');
  observeFailure = () => evaluate(`(() => ({stored: localStorage.getItem('cc.locale'), lang:document.documentElement.lang, dir:document.documentElement.dir, route:location.hash, mode:document.querySelector('.cc-timeline-mode-status')?.textContent, ready:document.readyState}))()`);
  async function click(selector) {
    const point = await evaluate(`(() => {const node = document.querySelector(${JSON.stringify(selector)}); if (!node || node.disabled) throw Error('button unavailable'); const r = node.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  }
  const initial = await send('Page.addScriptToEvaluateOnNewDocument', { source: "try { localStorage.setItem('cc.locale', 'en'); } catch {}" });
  await viewport(1440, 900);
  await send('Page.navigate', { url: origin + '/' });
  await eventually(() => evaluate("!!document.querySelector('button[title=\"New Project\"]')"), 'actual dashboard Create project');
  await click('button[title="New Project"]');
  await eventually(() => evaluate("document.querySelectorAll('.cc-timeline-mode-button').length === 6"), 'real editor timeline toolbar');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: initial.identifier });
  async function state(expected, lang) {
    return await eventually(async () => {
      const observed = await evaluate(`(() => {
        const buttons=[...document.querySelectorAll('.cc-timeline-mode-button')];
        const pressed=buttons.filter(b=>b.getAttribute('aria-pressed')==='true');
        const status=document.querySelector('.cc-timeline-mode-status');
        const selected=pressed[0];
        if(!selected || !status) return null;
        const b=selected.getBoundingClientRect();
        const c=getComputedStyle(selected);
        return {count:buttons.length,pressed:pressed.map(b=>b.getAttribute('aria-label')),status:status.textContent.trim(),
          lang:document.documentElement.lang,dir:document.documentElement.dir,
          border:c.borderBottomColor,shadow:c.boxShadow,outline:c.outlineStyle,active:document.activeElement===selected,
          x:b.x,y:b.y,w:b.width,h:b.height,viewport:innerWidth, clips:document.querySelectorAll('[data-timeline-clip]').length};
      })()`);
      if(observed?.status!==expected || observed?.lang!==lang) return null;
      assert.equal(observed.count,6);
      assert.deepEqual(observed.pressed,[expected]);
      assert.equal(observed.dir,lang==='ar'?'rtl':'ltr');
      assert.notEqual(observed.shadow,'none','visible selected indicator');
      assert.ok(observed.w>=24 && observed.h>=24 && observed.x>=0 && observed.x+observed.w<=observed.viewport,JSON.stringify(observed));
      assert.equal(observed.clips,0,'mode change never inserts media');
      return observed;
    }, `mode ${expected} (${lang})`, 15000);
  }
  const names = { en:['Select','Ripple trim','Slip','Rate stretch','Blade','Pen'], ar:['تحديد','تقليم تموّجي','انزلاق','تمديد السرعة','شفرة','قلم'] };
  function button(name) {return '.cc-timeline-mode-button[aria-label='+JSON.stringify(name)+']';}
  async function setMode(name,lang) {
    await click(button(name));
    const s=await state(name,lang);
    report(`${lang} actual pointer: ${name}; selected border ${s.border}`);
  }
  await state(names.en[0],'en');
  await screenshot('timeline-en-selection.png');
  for (const name of names.en.slice(1)) await setMode(name,'en');
  await setMode('Rate stretch','en');
  await click(button('Rate stretch'));
  await state('Select','en');
  report('Click selected Rate stretch again returns to Select');
  async function press(name,key,lang) {
    assert.equal(await evaluate(`(() => {const b=document.querySelector(${JSON.stringify(button(name))});b.focus();return document.activeElement===b;})()`),true);
    assert.equal(await evaluate(`(() => {
      window.__occModeKeys=[];
      for (const type of ['keydown','keyup','click']) window.addEventListener(type,event=>{
        if(event.target instanceof Element && event.target.closest('.cc-timeline-mode-button'))
          setTimeout(()=>window.__occModeKeys.push({type,key:event.key??null,trusted:event.isTrusted,defaultPrevented:event.defaultPrevented}),0);
      },{capture:true,once:true});
      return true;
    })()`),true);
    const code=key===' '?'Space':'Enter'; const vk=key===' '?32:13;
    await send('Input.dispatchKeyEvent',{type:'keyDown',key,code,text:key===' '?' ':'\r',unmodifiedText:key===' '?' ':'\r',windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk});
    try { await state(name,lang); } finally { report('Native event trace: '+JSON.stringify(await evaluate('window.__occModeKeys'))); }
    report(`${lang} actual native ${code}: ${name}`);
  }
  await press('Blade',' ','en');
  await screenshot('timeline-en-blade.png');
  await press('Pen','Enter','en');
  // V is still the same original editor keyboard shortcut from the timeline surface.
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'v',code:'KeyV',text:'v',windowsVirtualKeyCode:86});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'v',code:'KeyV',windowsVirtualKeyCode:86});
  await state('Select','en');
  report('Timeline V shortcut restored Select');
  assert.equal(await evaluate(`(() => {
    const select=[...document.querySelectorAll('select')].find(node=>[...node.options].some(option=>option.value==='ar'));
    if(!select)return false;
    select.value='ar';select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));return true;
  })()`),true,'actual editor language selector');
  await state(names.ar[0],'ar');
  await setMode(names.ar[4],'ar');
  await screenshot('timeline-ar-blade.png');
  await press(names.ar[1],' ','ar');
  await screenshot('timeline-ar-trim.png');
  await viewport(950,800);
  await state(names.ar[1],'ar');
  await screenshot('timeline-ar-compact.png');
  report(`Blocked external browser origins: ${blocked.size}`);
  report('PASS actual EN/AR timeline modes, pointer + native keyboard + editor shortcut; no media imported or edited');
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
