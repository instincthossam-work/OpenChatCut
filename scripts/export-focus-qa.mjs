// Real Chrome smoke (optional PR job); all browser requests except loopback are blocked.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const origin = 'http://127.0.0.1:5199';
const artifact = process.env.EXPORT_FOCUS_ARTIFACT_DIR ?? 'export-focus-artifacts';
const chromePath = process.env.EXPORT_FOCUS_CHROME ?? 'google-chrome';
const profile = await mkdtemp(join(tmpdir(), 'openchatcut-export-focus-browser-'));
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
      const pathname=url.startsWith(origin+'/')?new URL(url).pathname:'';
      const invokes=event.params.request.method==='POST' && (/^\/generate\//.test(pathname)||/^\/api\/agent-runs\/[^/]+\/start$/.test(pathname)||/^\/export\/job$/.test(pathname));
      if(invokes)blockedInvocations.add(pathname);
      const local = !invokes && (url.startsWith(origin + '/') || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:'));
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
  captureFailure = () => screenshot('export-focus-failure.png');
  observeFailure = () => evaluate(`(() => ({stored: localStorage.getItem('cc.locale'), lang:document.documentElement.lang, dir:document.documentElement.dir, route:location.hash, mode:document.querySelector('.cc-timeline-mode-status')?.textContent, ready:document.readyState}))()`);
  async function click(selector) {
    const point = await evaluate(`(() => {const node = document.querySelector(${JSON.stringify(selector)}); if (!node || node.disabled) throw Error('button unavailable'); const r = node.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
  }
  const fixed=process.env.EXPORT_FOCUS_EXPECT==='fixed';
  const initial=await send('Page.addScriptToEvaluateOnNewDocument',{source:"try {localStorage.setItem('cc.locale','en')}catch{}"});
  await viewport(1280,800);
  await send('Page.navigate',{url:origin+'/'});
  await eventually(()=>evaluate("!!document.querySelector('button[title=\"New Project\"]')"),'actual dashboard create');
  await click('button[title="New Project"]');
  await eventually(()=>evaluate("!!document.querySelector('.cc-topbar button[aria-label*=MP4]')"),'actual editor');
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:initial.identifier});
  const triggerSelector='.cc-topbar button[aria-label*="MP4"]';
  async function key(key,code,vk,mod=0,text) {
    await send('Input.dispatchKeyEvent',{type:text===undefined?'rawKeyDown':'keyDown',key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk,modifiers:mod,...(text===undefined?{}:{text,unmodifiedText:text})});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:vk,nativeVirtualKeyCode:vk,modifiers:mod});
  }
  const active=()=>evaluate(`(() => {
    const e=document.activeElement,p=document.querySelector('.cc-export-panel');
    return {inside:!!p?.contains(e),modal:!!p,tag:e?.tagName,cls:typeof e?.className==='string'?e.className:'',label:e?.getAttribute('aria-label')||e?.getAttribute('title')||e?.textContent?.trim().slice(0,45),scope:e?.closest('[data-cc-shortcut-surface]')?.dataset.ccShortcutSurface,trigger:e===document.querySelector(${JSON.stringify(triggerSelector)})};
  })()`);
  async function prepTrace(){
    await evaluate(`(() => {window.__occFocusTrace=[];window.__occTraceHook??=(event=>{const target=event.target;setTimeout(()=>window.__occFocusTrace.push({type:event.type,key:event.key,shift:event.shiftKey,trusted:event.isTrusted,prevented:event.defaultPrevented,tag:target?.tagName,inside:!!target?.closest?.('.cc-export-panel')}),0)});for(const type of ['keydown','keyup'])window.addEventListener(type,window.__occTraceHook,true)})()`);
  }
  async function boundary(last){
    const selector='button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex]';
    return await evaluate(`(() => {const p=document.querySelector('.cc-export-panel');if(!p)return null;const nodes=[...p.querySelectorAll(${JSON.stringify(selector)})].filter(e=>e.tabIndex>=0&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden],[inert]'));const first=nodes[0],last=nodes.at(-1);const e=${last?'last':'first'};if(!e)return null;e.focus();return {count:nodes.length,tag:e.tagName,label:e.getAttribute('aria-label')||e.title||e.textContent?.trim().slice(0,40),firstLabel:first.getAttribute('aria-label')||first.title||first.textContent?.trim().slice(0,40),lastLabel:last.getAttribute('aria-label')||last.title||last.textContent?.trim().slice(0,40),focused:document.activeElement===e};})()`);
  }
  async function exercise(language) {
    const beforeRoute=await evaluate('location.hash');
    const timeBefore=await evaluate("document.querySelector('.cc-timeline-timecode')?.textContent");
    await prepTrace();
    assert.equal(await evaluate(`(() => {const e=document.querySelector(${JSON.stringify(triggerSelector)});e.focus();return document.activeElement===e;})()`),true);
    await key('Enter','Enter',13,0,'\r');
    await eventually(()=>evaluate("!!document.querySelector('.cc-export-panel[role=dialog]')"),language+' actual Enter opens Export modal',15000);
    const opened=await active();
    report(language+' opened via real Enter: '+JSON.stringify(opened));
    await screenshot(language+'-modal-open.png');
    await key('Tab','Tab',9);
    await delay(120);
    const afterTab=await active();
    report(language+' actual Tab: '+JSON.stringify(afterTab));
    if(fixed) {
      // Programmatic background focus (e.g. another component rerender) must
      // be redirected even if focus was moved without a Tab key.
      await evaluate(`document.querySelector(${JSON.stringify(triggerSelector)}).focus()`);
      const redirected=await active();
      assert.equal(redirected.inside,true,'background focus redirected');
      report(language+' attempted background focus redirected: '+JSON.stringify(redirected));
    }
    await screenshot(language+'-modal-tab.png');
    const first=await boundary(false);assert.ok(first?.focused);
    await key('Tab','Tab',9,8);
    await delay(100);
    const backward=await active();
    report(language+' Shift+Tab from first '+JSON.stringify({first,after:backward}));
    const last=await boundary(true);assert.ok(last?.focused);
    await key('Tab','Tab',9);
    await delay(100);
    const forward=await active();
    report(language+' Tab from last '+JSON.stringify({last,after:forward}));
    // A native form control should still respond to ArrowDown without sending
    // keyboard actions to the timeline. Do not activate Export.
    if(fixed) {
      // Changing tab alters the available native controls. The trap should
      // discover the newly visible/enabled last control rather than cache it.
      await click('#cc-export-tab-subtitles');
      await eventually(()=>evaluate("document.querySelector('#cc-export-tab-subtitles')?.getAttribute('aria-selected')==='true'"),'subtitles tab');
      const dynamicLast=await boundary(true);assert.ok(dynamicLast?.focused);
      await key('Tab','Tab',9);await delay(50);
      const wrapped=await active();assert.ok(wrapped.inside&&wrapped.label===dynamicLast.firstLabel,'dynamic tab boundary wraps');
      report(language+' dynamic subtitles focus stops: '+JSON.stringify(dynamicLast));
      await click('#cc-export-tab-video');
      await eventually(()=>evaluate("document.querySelector('#cc-export-tab-video')?.getAttribute('aria-selected')==='true'"),'video tab restored');
    }
    const nativeSelect=await evaluate(`(() => {const n=[...document.querySelectorAll('.cc-export-panel select')].find(x=>!x.disabled&&x.options.length>1);if(!n)return null;n.selectedIndex=0;n.focus();return {before:n.value,active:document.activeElement===n}})()`);
    if(nativeSelect){
      await key('ArrowDown','ArrowDown',40);
      await delay(100);
      const arrow=await evaluate("({value:document.activeElement?.value,inside:!!document.activeElement?.closest('.cc-export-panel')})");
      report(language+' native select ArrowDown '+JSON.stringify({nativeSelect,arrow}));
      if(fixed){assert.equal(arrow.inside,true);assert.notEqual(arrow.value,nativeSelect.before,'native select changes option');}
    }
    assert.ok(await boundary(false));
    await key('Escape','Escape',27);
    await delay(200);
    const escaped=await active();
    report(language+' actual Escape: '+JSON.stringify(escaped));
    await screenshot(language+'-escape.png');
    const trace=await evaluate('window.__occFocusTrace');
    report(language+' trusted key evidence '+JSON.stringify(trace));
    if(fixed){
      assert.ok(opened.inside,'initial focus inside modal');
      assert.ok(afterTab.inside,'Tab stays in modal');
      assert.ok(backward.inside&&backward.label===first.lastLabel,'Shift+Tab wraps first to last');
      assert.ok(forward.inside&&forward.label===last.firstLabel,'Tab wraps last to first');
      assert.equal(escaped.modal,false,'Escape closes modal');
      assert.equal(escaped.trigger,true,'focus returned to original export trigger');
      // The pre-existing pointer close paths still work, and now preserve focus.
      await click(triggerSelector);
      await eventually(()=>evaluate("!!document.querySelector('.cc-export-panel')"),'pointer opens modal');
      await click('.cc-export-close');
      await eventually(()=>evaluate("!document.querySelector('.cc-export-panel')"),'pointer X closes modal');
      assert.equal((await active()).trigger,true,'X close returns focus');
      await click(triggerSelector);
      await eventually(()=>evaluate("!!document.querySelector('.cc-export-panel')"),'pointer opens modal again');
      await send('Input.dispatchMouseEvent',{type:'mousePressed',x:2,y:2,button:'left',clickCount:1});
      await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:2,y:2,button:'left',clickCount:1});
      await eventually(()=>evaluate("!document.querySelector('.cc-export-panel')"),'backdrop click closes modal');
      assert.equal((await active()).trigger,true,'backdrop close returns focus');
      report(language+' pointer X and backdrop close preserve original trigger focus');
    }else{
      assert.ok(!opened.inside||!afterTab.inside||!backward.inside||!forward.inside||escaped.modal,'baseline demonstrates missing modal focus or Escape');
      report('BASELINE FINDING '+language+': '+JSON.stringify({initialInside:opened.inside,tabInside:afterTab.inside,backwardInside:backward.inside,forwardInside:forward.inside,escapeClosed:!escaped.modal}));
      if(escaped.modal){
        await click('.cc-export-close');
        await eventually(()=>evaluate("!document.querySelector('.cc-export-panel')"),'manual close baseline');
        report(language+' after manual close: '+JSON.stringify(await active()));
      }
    }
    assert.equal(await evaluate('location.hash'),beforeRoute,'no navigation escaped editor');
    assert.equal(await evaluate("document.querySelector('.cc-timeline-timecode')?.textContent"),timeBefore,'no playback/seek triggered');
    assert.equal(blockedInvocations.size,0,'no export or provider invocation');
  }
  await exercise('en');
  assert.equal(await evaluate(`(() => {const s=[...document.querySelectorAll('header select')].find(e=>[...e.options].some(o=>o.value==='ar'));if(!s)return false;s.value='ar';s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}));return true})()`),true,'actual editor locale control');
  await eventually(()=>evaluate("document.documentElement.lang==='ar' && document.documentElement.dir==='rtl'"),'Arabic locale');
  await exercise('ar');
  report(fixed?'PASS modal focus/Tab/Escape/return in EN and AR':'BASELINE VERIFIED missing modal focus behavior in EN and AR');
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
