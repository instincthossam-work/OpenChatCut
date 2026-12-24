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
  const initial=await send('Page.addScriptToEvaluateOnNewDocument',{source:"try {localStorage.setItem('cc.locale','en')}catch{}"});
  await viewport(1280,800);
  await send('Page.navigate',{url:origin+'/'});
  await eventually(()=>evaluate("!!document.querySelector('button[title=\"New Project\"]')"),'real dashboard create');
  await click('button[title="New Project"]');
  await eventually(()=>evaluate("!!document.querySelector('.cc-topbar-title span')"),'real editor header');
  await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:initial.identifier});

  // Capture real positions, visible title, and actions. A non-overlapping title
  // is distinct from whether action alignment is correctly mirrored.
  const longEN='Long project title — OpenChatCut timeline QA, dramatic storytelling and design notes for example exports 2026';
  const longAR='اسم مشروع تجريبي طويل جدًا لاختبار الشريط العلوي وتحرير الاسم وتصدير الفيديو بالعربية OpenChatCut 2026';
  let rtlEndGapFinding=false;
  async function measure(language,width,expectedName,hidden=false) {
    await viewport(width,800);
    const state=await eventually(async()=>{
      const m=await evaluate(`(() => {
        const bar=document.querySelector('.cc-topbar');
        const title=bar?.querySelector('.cc-topbar-title');
        const name=title?.querySelector('span');
        const actions=bar?.querySelector('.cc-topbar-actions');
        const exportButton=actions?.querySelector('button[aria-label*="MP4"]');
        if(!title||!name||!actions||!exportButton)return null;
        const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,left:r.left,right:r.right,top:r.top,bottom:r.bottom}};
        return {bar:box(bar),title:box(title),name:box(name),actions:box(actions),export:box(exportButton),
          displayed:getComputedStyle(title).display,ellipsis:getComputedStyle(name).textOverflow,scrollWidth:name.scrollWidth,
          nameText:name.textContent,tooltip:name.title,dir:document.documentElement.dir,lang:document.documentElement.lang,
          style:getComputedStyle(actions).marginLeft,viewport:innerWidth};
      })()`);
      if(!m||m.lang!==language||m.nameText!==expectedName||m.viewport!==width)return null;
      assert.equal(m.dir,language==='ar'?'rtl':'ltr');
      const eps=2;
      if(hidden) {assert.equal(m.displayed,'none','800 or less hides title');assert.equal(m.title.w,0);}
      else {
        assert.notEqual(m.displayed,'none');
        assert.ok(m.title.w>30 && m.name.w>30,'project name has visible rename target');
        assert.ok(language==='ar'?m.title.left>=m.actions.right-eps:m.title.right<=m.actions.left+eps,'title/action boxes do not overlap');
        assert.ok(m.name.left>=m.title.left-eps && m.name.right<=m.title.right+eps,'name is clipped within title, not over actions');
        assert.equal(m.ellipsis,'ellipsis');
      }
      assert.ok(m.export.w>30 && m.export.left>=0 && m.export.right<=width,'export button entirely in viewport');
      assert.ok(m.actions.left>=0 && m.actions.right<=width,'actions in viewport');
      return m;
    },`${language} ${width} title geometry`,15000);
    const logicalEndGap=language==='ar'?state.actions.left-state.bar.left:state.bar.right-state.actions.right;
    if(language==='ar'&&logicalEndGap>20){rtlEndGapFinding=true;report(`FINDING RTL action cluster ${width}: logical end gap ${logicalEndGap.toFixed(1)}px, computed margin-left ${state.style}; not pinned to left edge`);}
    report(`${language} ${width}: title ${state.title.w.toFixed(1)}px (name scrollWidth=${state.scrollWidth}, tooltip=${state.tooltip}), actions x=${state.actions.left.toFixed(1)}–${state.actions.right.toFixed(1)}, end gap=${logicalEndGap.toFixed(1)}px, hidden=${hidden}`);
    await screenshot(`topbar-${language}-${width}.png`);
    // Exercise actual pointer export; do not start render/upload/payment.
    await click('.cc-topbar-actions button[aria-label*="MP4"]');
    await eventually(()=>evaluate("!!document.querySelector('.cc-export-panel[role=dialog] #cc-export-title')"),`${language} ${width} Export dialog`,15000);
    report(`${language} ${width}: actual Export click opened dialog`);
    if(width===950)await screenshot(`topbar-${language}-${width}-export.png`);
    await click('.cc-export-close');
    await eventually(()=>evaluate("!document.querySelector('.cc-export-panel')"),'close export');
    return state;
  }
  async function rename(name,language,width) {
    await viewport(width,800);
    const point=await evaluate(`(() => {const b=document.querySelector('.cc-topbar-title > span');const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    await send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
    await send('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:2});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:2});
    const input=await eventually(()=>evaluate(`(() => {
      const i=document.querySelector('.cc-topbar-title input');if(!i||document.activeElement!==i)return null;
      const r=i.getBoundingClientRect(),p=i.parentElement.getBoundingClientRect();
      return {width:r.width,x:r.x,right:r.right,parentLeft:p.left,parentRight:p.right,dir:i.dir};
    })()`),'actual title double-click rename input',10000);
    assert.equal(input.dir,'auto');
    assert.ok(input.width>30 && input.x>=input.parentLeft-2 && input.right<=input.parentRight+2,'rename input fits title');
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2});
    await send('Input.insertText',{text:name});
    await eventually(()=>evaluate(`document.querySelector('.cc-topbar-title input')?.value===${JSON.stringify(name)}`),'native text entry');
    await screenshot(`topbar-${language}-${width}-rename.png`);
    await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',text:'\r',unmodifiedText:'\r',windowsVirtualKeyCode:13});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
    await eventually(()=>evaluate(`document.querySelector('.cc-topbar-title > span')?.textContent===${JSON.stringify(name)}`),'rename committed');
    report(`${language} ${width}: actual title double-click, input ${input.width.toFixed(1)}px, native long-name text and Enter committed`);
  }
  await rename(longEN,'en',950);
  await measure('en',950,longEN);
  await measure('en',1280,longEN);
  await measure('en',801,longEN);
  await measure('en',800,longEN,true);
  await viewport(950,800);
  await click('.cc-topbar-actions button[aria-label="Switch UI language"]');
  await eventually(()=>evaluate("!!document.querySelector('[role=menu] [role=menuitemradio]')"),'actual language menu');
  const arPoint=await evaluate(`(() => {const b=[...document.querySelectorAll('[role=menuitemradio]')].find(e=>e.textContent.includes('العربية'));if(!b)return null;const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  assert.ok(arPoint);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',...arPoint,button:'left',clickCount:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',...arPoint,button:'left',clickCount:1});
  await eventually(()=>evaluate("document.documentElement.lang==='ar' && document.documentElement.dir==='rtl'"),'actual Arabic menu switch');
  await rename(longAR,'ar',950);
  await measure('ar',950,longAR);
  await measure('ar',1280,longAR);
  await measure('ar',801,longAR);
  await measure('ar',800,longAR,true);
  await viewport(950,800);
  assert.equal(await evaluate(`document.querySelector('.cc-topbar-title > span')?.textContent===${JSON.stringify(longAR)}`),true,'title returns after resizing');
  report('800px title is hidden by design; rename not available through title at that width, but Export is reachable. Title returns at 950.');
  report('Geometry/rename/Export PASS for tested widths; RTL logical-end pinning '+(rtlEndGapFinding?'FINDING (see gaps above)':'observed'));
  report('No media imported, no export submitted or external generation; blocked browser origins: '+blocked.size);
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
