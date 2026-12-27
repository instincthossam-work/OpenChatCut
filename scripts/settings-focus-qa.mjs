// Real Chrome smoke (optional PR job); all browser requests except loopback are blocked.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:5199';
const artifact = process.env.SETTINGS_FOCUS_ARTIFACT_DIR ?? 'settings-focus-artifacts';
const chromePath = process.env.SETTINGS_FOCUS_CHROME ?? 'google-chrome';
const profile = await mkdtemp(join(tmpdir(), 'openchatcut-settings-focus-browser-'));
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
  const blockedInvocations=new Set();
  let blockedLocaleMirrors=0;
  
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
      const pathname=url.startsWith(origin+'/')?new URL(url).pathname:'';
      const invokes=event.params.request.method==='POST' && (/^\/generate\//.test(pathname)||/^\/api\/agent-runs\/[^/]+\/start$/.test(pathname)||/^\/export\/job$/.test(pathname)||pathname==='/api/keys'||/test-connection/.test(pathname));
      if(invokes) {
        // Locale startup sync is an existing non-secret housekeeping write, not the
        // Settings save under test. Block it as well, but classify only its exact shape.
        let localeOnly=false;
        if(pathname==='/api/keys') {
          try {const body=JSON.parse(event.params.request.postData??'null');localeOnly=body&&Object.keys(body).length===1&&['en','ar'].includes(body.UI_LOCALE);} catch {}
        }
        if(localeOnly)blockedLocaleMirrors++;
        else blockedInvocations.add(pathname);
      }
      const local = !invokes && (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:'));
      if (!local) {
        try { blocked.add(new URL(url).origin); } catch { blocked.add('non-loopback'); }
      }
      void send(local ? 'Fetch.continueRequest' : 'Fetch.failRequest', {
        requestId: event.params.requestId, ...(local ? {} : { errorReason: 'BlockedByClient' }),
      }).catch(() => undefined);
    }
  });
  await send('Page.enable');
  await send('DOM.enable');
  await send('Runtime.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });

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
  captureFailure = () => screenshot('settings-focus-failure.png');
  observeFailure = () => evaluate(`(() => ({stored: localStorage.getItem('cc.locale'), lang:document.documentElement.lang, dir:document.documentElement.dir, route:location.hash, mode:document.querySelector('.cc-timeline-mode-status')?.textContent, ready:document.readyState}))()`);
  async function click(selector) {
    const point = await evaluate(`(() => {const node = document.querySelector(${JSON.stringify(selector)}); if (!node || node.disabled) throw Error('button unavailable'); const r = node.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  }

  const names = {
    en: { title: 'Settings · API Keys', display: 'Show', scale: 'Interface scale', save: 'Save', warn: 'Unsaved changes' },
    ar: { title: 'الإعدادات · مفاتيح API', display: 'إظهار', scale: 'مقياس الواجهة', save: 'حفظ', warn: 'تغييرات غير محفوظة' },
  };
  const dialogSelector = 'dialog[aria-modal="true"]';
  const active = () => evaluate(`(() => {
    const d=document.querySelector(${JSON.stringify(dialogSelector)});
    const e=document.activeElement;
    return {modal:!!d?.open, inside:!!d?.contains(e), initial:e?.hasAttribute('data-settings-initial-focus'), tag:e?.tagName, label:e?.getAttribute('aria-label')||e?.title||e?.innerText?.trim().slice(0,45), opener:e===window.__settingsOpener};
  })()`);
  async function key(key,code,vk,modifiers=0,text,repeat=false) {
    await send('Input.dispatchKeyEvent',{type:text===undefined?'rawKeyDown':'keyDown',key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk,modifiers,autoRepeat:repeat,...(text===undefined?{}:{text,unmodifiedText:text})});
    if (!repeat) await send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk,modifiers});
  }
  async function boundary(last) {
    return evaluate(`(() => {
      const dialog=document.querySelector(${JSON.stringify(dialogSelector)});
      const nodes=[...dialog.querySelectorAll('button,input,select,textarea,a[href],[tabindex],[contenteditable="true"]')].filter(e=>e.tabIndex>=0&&!e.matches(':disabled')&&!e.closest('[inert]')&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden');
      window.__settingsFirst=nodes[0]; window.__settingsLast=nodes.at(-1);
      const target=${last?'nodes.at(-1)':'nodes[0]'};target?.focus();
      return {count:nodes.length,focused:document.activeElement===target};
    })()`);
  }
  async function selectNamedButton(name) {
    const index=await evaluate(`(() => [...document.querySelectorAll(${JSON.stringify(dialogSelector+' button')})].findIndex(b=>b.innerText.trim()===${JSON.stringify(name)}&&b.getClientRects().length&&!b.disabled))()`);
    assert.ok(index>=0,'visible settings button: '+name);
    const point=await evaluate(`(() => {const b=document.querySelectorAll(${JSON.stringify(dialogSelector+' button')})[${index}];b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
  }
  async function openAndAssert(language) {
    const {title}=names[language];
    await eventually(()=>evaluate(`!![...document.querySelectorAll('button')].find(e=>e.getAttribute('aria-label')===${JSON.stringify(title)})`),language+' dashboard Settings opener');
    assert.equal(await evaluate(`(() => {const e=[...document.querySelectorAll('button')].find(e=>e.getAttribute('aria-label')===${JSON.stringify(title)});window.__settingsOpener=e;e.focus();return document.activeElement===e;})()`),true,'focus real opener');
    await key('Enter','Enter',13,0,'\r');
    await eventually(()=>evaluate(`document.querySelector(${JSON.stringify(dialogSelector)})?.matches(':modal')`),language+' actual native modal opened');
    const first=await active();
    assert.ok(first.modal&&first.inside&&first.initial,'initial Close focus inside native modal');
    assert.equal(await evaluate(`document.querySelector(${JSON.stringify(dialogSelector)})?.getAttribute('aria-label')`),title,'translated name');
    await evaluate('window.__settingsOpener.focus()');
    assert.ok((await active()).inside,'background programmatic focus refused');
    report(language+' named native modal + initial focus + background inert: '+JSON.stringify(first));
  }
  async function exercise(language) {
    const {display,scale,save,warn}=names[language];
    const initial=await send('Page.addScriptToEvaluateOnNewDocument',{source:'try {localStorage.setItem("cc.locale",'+JSON.stringify(language)+')}catch{}'});
    await send('Page.navigate',{url:origin+'/'});
    await eventually(()=>evaluate(`document.documentElement.lang===${JSON.stringify(language)}`),language+' document locale');
    await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:initial.identifier});
    await openAndAssert(language);
    await screenshot(language+'-settings-open.png');
    assert.ok((await boundary(false)).focused);
    await key('Tab','Tab',9,8);await delay(100);
    assert.equal(await evaluate('document.activeElement===window.__settingsLast'),true,'Shift+Tab wraps');
    assert.ok((await boundary(true)).focused);
    await key('Tab','Tab',9);await delay(100);
    assert.equal(await evaluate('document.activeElement===window.__settingsFirst'),true,'Tab wraps');
    report(language+' actual trusted Tab and Shift+Tab wrap');
    // Native select is a harmless staged preference, not a key/credential, never saved.
    await selectNamedButton(display);
    await eventually(()=>evaluate(`[...document.querySelectorAll(${JSON.stringify(dialogSelector+' select')})].some(e=>[...e.options].some(o=>o.value==='0.8')&&[...e.options].some(o=>o.value==='1.5'))`),language+' interface scale selector');
    const before=await evaluate(`(() => {const e=[...document.querySelectorAll(${JSON.stringify(dialogSelector+' select')})].find(e=>[...e.options].some(o=>o.value==='0.8')&&[...e.options].some(o=>o.value==='1.5'));e.focus();return {value:e.value,index:e.selectedIndex,length:e.options.length}})()`);
    await key(before.index>=before.length-1?'ArrowUp':'ArrowDown',before.index>=before.length-1?'ArrowUp':'ArrowDown',before.index>=before.length-1?38:40);
    await eventually(()=>evaluate(`[...document.querySelectorAll(${JSON.stringify(dialogSelector+' button')})].some(b=>b.innerText.trim()===${JSON.stringify(save)}&&!b.disabled)`),language+' dirty Save enabled');
    const after=await evaluate('document.activeElement?.value');
    assert.notEqual(after,before.value,'native scale preference changed without saving');
    // Avoid native dropdown-specific Escape semantics by explicitly moving focus to the Close button.
    await evaluate(`document.querySelector(${JSON.stringify(dialogSelector+' [data-settings-initial-focus]')}).focus()`);
    await key('Escape','Escape',27);
    await eventually(()=>evaluate(`document.querySelector(${JSON.stringify(dialogSelector)})?.innerText.includes(${JSON.stringify(warn)})`),language+' first Escape dirty warning',3000);
    assert.ok((await active()).modal,'first Escape preserves staged edit');
    await key('Escape','Escape',27,0,undefined,true);
    assert.ok((await active()).modal,'held Escape cannot discard dirty changes');
    await key('Escape','Escape',27);
    await eventually(()=>evaluate(`!document.querySelector(${JSON.stringify(dialogSelector)})`),language+' second deliberate Escape closes',4000);
    assert.ok((await active()).opener,'focus returned to actual opener after dirty discard');
    await screenshot(language+'-settings-closed.png');
    report(language+' dirty first Escape retained; held Escape retained; second deliberate Escape closed; opener focus returned');
    await openAndAssert(language);
    await key('Escape','Escape',27);
    await eventually(()=>evaluate(`!document.querySelector(${JSON.stringify(dialogSelector)})`),language+' clean Escape closes');
    assert.ok((await active()).opener,'focus returned after clean Escape');
    assert.deepEqual([...blockedInvocations],[],'no unexpected settings save, exports or provider invocation');
    report(language+' blocked automatic locale mirror count (no setting write): '+blockedLocaleMirrors);
    report(language+' clean Escape closes and returns focus');
  }

  async function editorKeyboardControl() {
    // Dashboard opener above is the user-facing proof. This separately exercises
    // the same Settings dialog as mounted within the actual timeline workspace.
    const initial=await send('Page.addScriptToEvaluateOnNewDocument',{source:'try {localStorage.setItem("cc.locale","en")}catch{}'});
    await send('Page.navigate',{url:origin+'/'});
    await eventually(()=>evaluate("!!document.querySelector('button[title=\"New Project\"]')"),'editor new-project entry');
    await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:initial.identifier});
    await click('button[title="New Project"]');
    await eventually(()=>evaluate("!!document.querySelector('[data-cc-shortcut-surface=\"timeline\"]')"),'actual timeline in editor');
    const before=await evaluate("({route:location.hash,time:document.querySelector('.cc-timeline-timecode')?.textContent})");
    const selected=await evaluate(`(() => {const b=[...document.querySelectorAll('.cc-chat-capability-banner button')].find(b=>b.innerText.trim()==='Open settings'&&b.getClientRects().length);
      if(b){window.__settingsOpener=b;b.focus();return 'visible opener';}
      const e=[...document.querySelectorAll('.cc-topbar button')].find(b=>!b.disabled&&b.getClientRects().length);
      window.__settingsOpener=e;e?.focus();window.dispatchEvent(new CustomEvent('openchatcut:open-settings',{detail:{route:'display/scale'}}));return 'internal route event';})()`);
    if(selected==='visible opener')await key('Enter','Enter',13,0,'\r');
    await eventually(()=>evaluate(`document.querySelector(${JSON.stringify(dialogSelector)})?.matches(':modal')`),'editor mounted Settings');
    assert.ok((await active()).inside,'editor modal initial focus inside');
    await evaluate("window.__editorKeyTrace=[];window.addEventListener('keydown',event=>window.__editorKeyTrace.push({key:event.key,trusted:event.isTrusted}))");
    await key('z','KeyZ',90,2);
    await key('b','KeyB',66);
    await key('Tab','Tab',9);
    assert.deepEqual(await evaluate('window.__editorKeyTrace'),[],'modal keyboard events do not reach editor window shortcut listeners');
    assert.equal((await active()).inside,true);
    await key('Escape','Escape',27);
    await eventually(()=>evaluate(`!document.querySelector(${JSON.stringify(dialogSelector)})`),'editor clean Escape closes');
    assert.equal((await active()).opener,true,'editor opener restored');
    assert.deepEqual(await evaluate("({route:location.hash,time:document.querySelector('.cc-timeline-timecode')?.textContent})"),before,'editor route/time unchanged');
    assert.deepEqual([...blockedInvocations],[],'no provider/save attempt in editor');
    report('editor Settings via '+selected+': trusted Ctrl+Z/B/Tab stopped before global shortcuts; route/time unchanged; focus returned');
  }

  await viewport(1280,800);
  await exercise('en');
  await exercise('ar');
  await editorKeyboardControl();
  report('PASS actual native Settings browser acceptance EN/AR: focus, inert background, Tab, dirty and clean Escape, focus return; zero paid/provider/save calls');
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
