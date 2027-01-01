// 桌面壳纯逻辑检查:env 解析 round-trip、mini-connect 前缀路由语义(插件挂载的
// 契约)、静态 MIME。跑法:npx tsx desktop/desktop.check.ts(已入 npm test 链)。
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import type { App, BrowserWindow } from 'electron';
import { parseEnvText } from './env-file.ts';
import { createMiniConnect, matchRoute, rewriteUrl } from './mini-connect.ts';
import {
  cacheControlForDistFile,
  COMPRESSIBLE_MIN_BYTES,
  CompressedVariantCache,
  distStaticMiddleware,
  HASHED_ASSET_CACHE_CONTROL,
  HTML_CACHE_CONTROL,
  isCompressibleDistFile,
  negotiateContentEncoding,
  STATIC_FILE_CACHE_CONTROL,
  staticMime,
} from './static-files.ts';
import {
  applyWindowsGpuCrashFallback,
  installWindowsGpuCrashRecovery,
  installWindowsRendererRecovery,
} from './window-recovery.ts';

// ── env-file ────────────────────────────────────────────────────────────
{
  const env = parseEnvText([
    'LLM_API_KEY=sk-plain',
    'A_QUOTED="v#1"',
    "B_SINGLE='x y'",
    'C_COMMENT=val # trailing note',
    'D_EMPTY=',
    '# 整行注释',
    'not a kv line',
    '  E_SPACED =  padded  ',
  ].join('\n'));
  assert.equal(env.LLM_API_KEY, 'sk-plain');
  assert.equal(env.A_QUOTED, 'v#1', '成对引号剥离,内部 # 保留');
  assert.equal(env.B_SINGLE, 'x y');
  assert.equal(env.C_COMMENT, 'val', '未引号值截断于 #');
  assert.ok(!('D_EMPTY' in env), '空值不入 seed');
  assert.equal(env.E_SPACED, 'padded');
  console.log('env-file parse: OK');
}

// ── mini-connect 路由语义 ────────────────────────────────────────────────
{
  assert.equal(matchRoute('/export', '/export'), '/');
  assert.equal(matchRoute('/export', '/export/job'), '/job', '整段前缀命中');
  assert.equal(matchRoute('/export', '/exportx'), null, '非段界不命中');
  assert.equal(matchRoute('/', '/anything'), '/anything');
  assert.equal(rewriteUrl('/export/job?a=1', '/export/job'), '/?a=1', 'query 保留');
  assert.equal(rewriteUrl('/upload?name=x', '/upload'), '/?name=x');
  assert.equal(rewriteUrl('/media/uploads/%E4%B8%AD.mp4', '/media/uploads'), '/%E4%B8%AD.mp4');
  console.log('mini-connect match/rewrite: OK');
}

// ── mini-connect 分发:next 推进、url 重写/复原、404、异步失败兜 500 ──────
type FakeRes = ServerResponse & { statusCode: number; body: string; ended: boolean };
function fakeRes(): FakeRes {
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 0, body: '', ended: false, headersSent: false, writableEnded: false,
    setHeader: (k: string, v: string) => { headers[k] = v; },
    writeHead(code: number) { res.statusCode = code; (res as { headersSent: boolean }).headersSent = true; return res; },
    end(chunk?: string) { res.ended = true; (res as { writableEnded: boolean }).writableEnded = true; if (chunk) res.body += chunk; },
    on: () => res,
  };
  return res as unknown as FakeRes;
}
function fakeReq(url: string): IncomingMessage {
  return { url, method: 'GET', headers: {} } as unknown as IncomingMessage;
}

async function tick(): Promise<void> { await new Promise((r) => setTimeout(r, 0)); }

{
  const errors: unknown[] = [];
  const app = createMiniConnect((e) => errors.push(e));
  const seen: string[] = [];
  app.use('/a', (req, _res, next) => { seen.push(`a:${req.url}`); next(); });
  app.use('/a/b', (req, _res, next) => { seen.push(`ab:${req.url}`); next(); });
  app.use((req, res) => { seen.push(`root:${req.url}`); res.writeHead(200); res.end('done'); });

  const res = fakeRes();
  app.handle(fakeReq('/a/b/c?q=1'), res);
  assert.deepEqual(seen, ['a:/b/c?q=1', 'ab:/c?q=1', 'root:/a/b/c?q=1'], '逐层重写,兜底层见原 url');
  assert.equal(res.statusCode, 200);

  const res404 = fakeRes();
  const app2 = createMiniConnect(() => {});
  app2.use('/only', (_req, res2) => { res2.writeHead(200); res2.end(); });
  app2.handle(fakeReq('/other'), res404);
  assert.equal(res404.statusCode, 404, '无命中 → 404');

  const res500 = fakeRes();
  const app3 = createMiniConnect((e) => errors.push(e));
  app3.use('/boom', async () => { throw new Error('kaput'); });
  app3.handle(fakeReq('/boom'), res500);
  await tick();
  assert.equal(res500.statusCode, 500, '异步拒绝 → 500');
  assert.match(res500.body, /kaput/);
  assert.equal(errors.length, 1);
  console.log('mini-connect dispatch: OK');
}

// ── staticMime ──────────────────────────────────────────────────────────
{
  assert.equal(staticMime('index.html'), 'text/html; charset=utf-8');
  assert.equal(staticMime('app.js'), 'text/javascript', 'ES module 严格 MIME');
  assert.equal(staticMime('style.css'), 'text/css');
  assert.equal(staticMime('font.woff2'), 'font/woff2');
  assert.equal(staticMime('lut.cube'), 'text/plain; charset=utf-8');
  assert.equal(staticMime('clip.mp4'), 'video/mp4', '媒体走 media-dir 表');
  console.log('staticMime: OK');
}

// ── dist cache policy ────────────────────────────────────────────────────
{
  // Vite-hashed assets are pinned for a year; the shell revalidates on
  // every load so a redeploy lands immediately; stable names get 1h.
  assert.equal(HASHED_ASSET_CACHE_CONTROL, 'public, max-age=31536000, immutable');
  assert.equal(HTML_CACHE_CONTROL, 'no-cache');
  assert.equal(STATIC_FILE_CACHE_CONTROL, 'public, max-age=3600');
  assert.equal(cacheControlForDistFile('assets/index-pmL6tN__.js'), HASHED_ASSET_CACHE_CONTROL);
  assert.equal(cacheControlForDistFile('assets/Editor-0bZ4wRtV.css'), HASHED_ASSET_CACHE_CONTROL);
  assert.equal(cacheControlForDistFile('assets/worker-a1B2c3D4.wasm'), HASHED_ASSET_CACHE_CONTROL);
  assert.equal(cacheControlForDistFile('index.html'), HTML_CACHE_CONTROL);
  assert.equal(cacheControlForDistFile('favicon.svg'), STATIC_FILE_CACHE_CONTROL);
  assert.equal(cacheControlForDistFile('openchatcut-icon.png'), STATIC_FILE_CACHE_CONTROL);
  assert.equal(cacheControlForDistFile('fonts/Cairo-Regular.woff2'), STATIC_FILE_CACHE_CONTROL);
  // A hashed-looking name outside assets/ is never pinned for a year,
  // and an unhashed file inside assets/ is not either.
  assert.equal(cacheControlForDistFile('templates/intro-abcdefgh.json'), STATIC_FILE_CACHE_CONTROL);
  assert.equal(cacheControlForDistFile('assets/plain.js'), STATIC_FILE_CACHE_CONTROL);
  console.log('dist cache policy: OK');
}

// ── dist compression: negotiation + extension predicate ───────────────────
{
  // Absent/empty/unknown-only headers and full refusal all mean identity
  // (never 406); highest q wins and br breaks ties against gzip.
  assert.equal(negotiateContentEncoding(undefined), 'identity');
  assert.equal(negotiateContentEncoding(''), 'identity');
  assert.equal(negotiateContentEncoding('deflate'), 'identity');
  assert.equal(negotiateContentEncoding('br'), 'br');
  assert.equal(negotiateContentEncoding('gzip'), 'gzip');
  assert.equal(negotiateContentEncoding('gzip, deflate, br'), 'br', 'tie goes to br');
  assert.equal(negotiateContentEncoding('br;q=0.5, gzip;q=0.9'), 'gzip', 'higher q wins');
  assert.equal(negotiateContentEncoding('br;q=0.9, gzip;q=0.5'), 'br');
  assert.equal(negotiateContentEncoding('gzip ; q=0.5 , br ; q=0.5'), 'br', 'spaces tolerated, tie to br');
  assert.equal(negotiateContentEncoding('BR'), 'br', 'case-insensitive');
  assert.equal(negotiateContentEncoding('br;q=0, gzip'), 'gzip', 'q=0 refuses br');
  assert.equal(negotiateContentEncoding('br;q=0, gzip;q=0'), 'identity', 'all refused → identity, no 406');
  assert.equal(negotiateContentEncoding('*'), 'br', 'wildcard covers both, tie to br');
  assert.equal(negotiateContentEncoding('*;q=0'), 'identity');
  assert.equal(negotiateContentEncoding('gzip;q=0.8, *;q=0.9'), 'br', 'wildcard q applies to unlisted br');
  assert.equal(negotiateContentEncoding('br;q=0, *;q=0.5'), 'gzip', 'explicit refusal beats wildcard');
  assert.equal(negotiateContentEncoding('identity'), 'identity');
  assert.equal(negotiateContentEncoding('identity;q=1, br;q=0.5'), 'identity', 'explicit identity with higher q wins');
  assert.equal(negotiateContentEncoding(['gzip', 'br']), 'br', 'array header joined');

  for (const name of ['index.html', 'app.js', 'worker.mjs', 'style.css', 'app.js.map',
    'lut.cube', 'site.webmanifest', 'engine.wasm', 'font.ttf', 'font.otf', 'APP.JS']) {
    assert.equal(isCompressibleDistFile(name), true, `${name} compressible`);
  }
  // woff/woff2 are already compressed; svg/json/png go through
  // serveDiskFile and are out of scope even though they are text-ish.
  for (const name of ['font.woff', 'font.woff2', 'favicon.ico', 'icon.png',
    'favicon.svg', 'data.json', 'clip.mp4', 'no-extension', 'archive.tar.gz']) {
    assert.equal(isCompressibleDistFile(name), false, `${name} not compressible`);
  }
  assert.equal(COMPRESSIBLE_MIN_BYTES, 1024);
  console.log('dist compression negotiation: OK');
}

// ── dist compression: variant cache LRU + dedupe ─────────────────────────
{
  const cache = new CompressedVariantCache(100);
  let computes = 0;
  const compute = (bytes: number) => async () => {
    computes += 1;
    return Buffer.alloc(bytes, 1);
  };
  // Concurrent first requests for one key share a single computation.
  const [a, b] = await Promise.all([
    cache.getOrCompute('a', compute(60)),
    cache.getOrCompute('a', compute(60)),
  ]);
  assert.equal(computes, 1, 'in-flight dedupe');
  assert.equal(a, b);
  await cache.getOrCompute('b', compute(60)); // 120 > 100 → evicts LRU 'a'
  assert.equal(cache.bytes, 60);
  assert.equal(cache.size, 1);
  await cache.getOrCompute('a', compute(10)); // recomputed after eviction
  assert.equal(computes, 3);
  // Touching 'b' makes 'a' the LRU entry; the next insert evicts 'a'.
  await cache.getOrCompute('b', compute(60));
  assert.equal(computes, 3, 'cache hit does not recompute');
  await cache.getOrCompute('c', compute(50)); // 60+10+50 > 100 → evict 'a', then 'b' if still over
  assert.equal(cache.bytes, 50, 'LRU eviction by total bytes');
  // A variant larger than the whole cache is served but not pinned.
  const big = await cache.getOrCompute('big', compute(500));
  assert.equal(big?.length, 500);
  assert.equal(cache.bytes, 50, 'oversized variant not stored');
  // Negative entries (did not shrink) are cached at zero bytes.
  let nullComputes = 0;
  const nullCompute = async () => { nullComputes += 1; return null; };
  assert.equal(await cache.getOrCompute('flat', nullCompute), null);
  assert.equal(await cache.getOrCompute('flat', nullCompute), null);
  assert.equal(nullComputes, 1, 'negative result cached');
  console.log('dist compression cache: OK');
}

// ── dist compression: integration over a tmp dist/ ───────────────────────
{
  const dist = await mkdtemp(join(tmpdir(), 'openchatcut-dist-compression-'));
  const jsBody = Buffer.from(`export const answer = 42;\n${'// padding line\n'.repeat(400)}`);
  const htmlBody = Buffer.from(`<!doctype html><title>OpenChatCut</title>${'<p>مرحبا</p>'.repeat(300)}`);
  await mkdir(join(dist, 'assets'));
  await writeFile(join(dist, 'assets', 'app-abcdefgh.js'), jsBody);
  await writeFile(join(dist, 'assets', 'small.js'), 'export {};');
  await writeFile(join(dist, 'index.html'), htmlBody);
  await writeFile(join(dist, 'font.woff2'), Buffer.alloc(4096, 7));
  await writeFile(join(dist, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');

  const middleware = distStaticMiddleware(dist);
  const server = createServer((req, res) => {
    void middleware(req, res, () => { res.writeHead(404); res.end(); });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const port = address.port;

  type RawResponse = { status: number; headers: Record<string, string | string[] | undefined>; body: Buffer };
  const raw = (method: string, path: string, headers: Record<string, string> = {}): Promise<RawResponse> =>
    new Promise((resolve, reject) => {
      const req = httpRequest({ host: '127.0.0.1', port, path, method, headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
      });
      req.on('error', reject);
      req.end();
    });

  try {
    const br = await raw('GET', '/assets/app-abcdefgh.js', { 'accept-encoding': 'gzip, deflate, br' });
    assert.equal(br.status, 200);
    assert.equal(br.headers['content-encoding'], 'br');
    assert.ok(String(br.headers.vary).toLowerCase().includes('accept-encoding'), 'Vary on compressed');
    assert.match(String(br.headers.etag), /-br"$/, 'br variant ETag suffix');
    assert.equal(br.headers['cache-control'], HASHED_ASSET_CACHE_CONTROL, 'cache policy unchanged');
    assert.equal(Number(br.headers['content-length']), br.body.length);
    assert.ok(br.body.length < jsBody.length, 'compressed smaller than original');
    assert.deepEqual(brotliDecompressSync(br.body), jsBody, 'br body decompresses to original');

    const gz = await raw('GET', '/assets/app-abcdefgh.js', { 'accept-encoding': 'gzip' });
    assert.equal(gz.headers['content-encoding'], 'gzip');
    assert.match(String(gz.headers.etag), /-gzip"$/, 'gzip variant ETag suffix');
    assert.deepEqual(gunzipSync(gz.body), jsBody, 'gzip body decompresses to original');

    const identity = await raw('GET', '/assets/app-abcdefgh.js');
    assert.equal(identity.headers['content-encoding'], undefined, 'no Accept-Encoding → identity');
    assert.ok(String(identity.headers.vary).toLowerCase().includes('accept-encoding'), 'Vary on identity too');
    assert.doesNotMatch(String(identity.headers.etag), /-(br|gzip)"$/, 'identity ETag has no suffix');
    assert.deepEqual(identity.body, jsBody);

    // 304 only against the negotiated variant.
    const notModified = await raw('GET', '/assets/app-abcdefgh.js',
      { 'accept-encoding': 'br', 'if-none-match': String(br.headers.etag) });
    assert.equal(notModified.status, 304);
    assert.equal(notModified.headers.etag, br.headers.etag);
    assert.ok(String(notModified.headers.vary).toLowerCase().includes('accept-encoding'), 'Vary on 304');
    const wrongVariant = await raw('GET', '/assets/app-abcdefgh.js',
      { 'accept-encoding': 'gzip', 'if-none-match': String(br.headers.etag) });
    assert.equal(wrongVariant.status, 200, 'br ETag must not 304 a gzip request');
    assert.equal(wrongVariant.headers['content-encoding'], 'gzip');
    const identityTag = await raw('GET', '/assets/app-abcdefgh.js',
      { 'accept-encoding': 'br', 'if-none-match': String(identity.headers.etag) });
    assert.equal(identityTag.status, 200, 'identity ETag must not 304 a br request');

    // HEAD mirrors GET headers (compressed length) with no body.
    const head = await raw('HEAD', '/assets/app-abcdefgh.js', { 'accept-encoding': 'br' });
    assert.equal(head.status, 200);
    assert.equal(head.headers['content-encoding'], 'br');
    assert.equal(head.headers['content-length'], br.headers['content-length']);
    assert.equal(head.body.length, 0);

    // Range is never compressed; the direct path keeps ignoring it
    // (whole identity file), as before this change.
    const range = await raw('GET', '/assets/app-abcdefgh.js',
      { 'accept-encoding': 'br', range: 'bytes=0-99' });
    assert.equal(range.headers['content-encoding'], undefined, 'Range → identity');
    assert.deepEqual(range.body, jsBody);

    const small = await raw('GET', '/assets/small.js', { 'accept-encoding': 'br' });
    assert.equal(small.headers['content-encoding'], undefined, 'under 1KiB → identity');

    const woff2 = await raw('GET', '/font.woff2', { 'accept-encoding': 'br' });
    assert.equal(woff2.headers['content-encoding'], undefined, 'woff2 already compressed → identity');
    assert.equal(woff2.headers.vary, undefined, 'no Vary on non-compressible files');

    // svg is delegated to serveDiskFile: identity, sandbox CSP intact.
    const svg = await raw('GET', '/favicon.svg', { 'accept-encoding': 'br' });
    assert.equal(svg.headers['content-encoding'], undefined, 'svg out of scope → identity');
    assert.equal(svg.headers['content-security-policy'], 'sandbox');

    const html = await raw('GET', '/', { 'accept-encoding': 'gzip' });
    assert.equal(html.headers['content-encoding'], 'gzip');
    assert.equal(html.headers['cache-control'], HTML_CACHE_CONTROL, 'shell still no-cache');
    assert.deepEqual(gunzipSync(html.body), htmlBody);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(dist, { recursive: true, force: true });
  }
  console.log('dist compression integration: OK');
}

// Editor windows must keep their MCP bridge heartbeat alive while in the
// background: Electron throttles background timers by default, which drops
// the long-poll touch cadence below the 35s online lease and leaves the
// editor registered but connected:false (issue #86).
{
  const main = await readFile(new URL('./main.ts', import.meta.url), 'utf8');
  const prefs = main.match(/webPreferences:\s*\{[\s\S]*?\}/g) ?? [];
  assert.ok(prefs.length >= 2, 'main and transcript windows define webPreferences');
  for (const block of prefs) {
    assert.match(block, /backgroundThrottling:\s*false/, 'every editor webPreferences keeps the bridge heartbeat running in the background');
  }
  assert.match(main, /if \(!hasSingleInstanceLock\)\s*\{\s*app\.quit\(\);\s*\}\s*else\s*\{\s*applyWindowsGpuCrashFallback\(app\);/,
    'GPU fallback runs only after profile selection and successful single-instance acquisition');
  assert.match(main, /webContents\.on\('did-finish-load',[\s\S]*?TRANSCRIPT_WINDOW_CHANNELS\.update, transcriptPayload/,
    'every floating-window load receives its latest transcript payload');
}

// Windows keeps the current GPU-fast path, but a real child/renderer crash
// repaints the window and makes the next launch use software rendering once.
{
  const userData = await mkdtemp(join(tmpdir(), 'openchatcut-gpu-recovery-'));
  const appEvents = new EventEmitter();
  let hardwareDisabled = 0;
  const fakeApp = {
    disableHardwareAcceleration: () => { hardwareDisabled += 1; },
    getPath: () => userData,
    on: appEvents.on.bind(appEvents),
    off: appEvents.off.bind(appEvents),
  } as unknown as App;
  const windowEvents = new EventEmitter();
  let reloads = 0;
  const fakeWindow = {
    isDestroyed: () => false,
    webContents: Object.assign(windowEvents, { reload: () => { reloads += 1; } }),
  } as unknown as BrowserWindow;
  const uninstallGpu = installWindowsGpuCrashRecovery(fakeApp, () => [fakeWindow], 'win32');
  appEvents.emit('child-process-gone', {}, { type: 'GPU', reason: 'clean-exit', exitCode: 0 });
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(reloads, 0, 'normal GPU termination does not reload windows');
  assert.equal(applyWindowsGpuCrashFallback(fakeApp, 'win32'), false, 'normal GPU termination leaves no fallback marker');
  appEvents.emit('child-process-gone', {}, { type: 'GPU', reason: 'crashed', exitCode: 7 });
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(reloads, 1, 'GPU loss repaints the open editor');
  uninstallGpu();
  assert.equal(applyWindowsGpuCrashFallback(fakeApp, 'win32'), true);
  assert.equal(hardwareDisabled, 1, 'the launch after a GPU crash uses software rendering');
  assert.equal(applyWindowsGpuCrashFallback(fakeApp, 'win32'), false, 'fallback applies for one session');

  const rendererEvents = new EventEmitter();
  let rendererReloads = 0;
  const rendererWindow = {
    isDestroyed: () => false,
    webContents: Object.assign(rendererEvents, { reload: () => { rendererReloads += 1; } }),
  } as unknown as BrowserWindow;
  const uninstallRenderer = installWindowsRendererRecovery(rendererWindow, 'win32');
  rendererEvents.emit('render-process-gone', {}, { reason: 'clean-exit', exitCode: 0 });
  rendererEvents.emit('render-process-gone', {}, { reason: 'oom', exitCode: 9 });
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(rendererReloads, 1, 'renderer OOM reloads into a fresh process');
  uninstallRenderer();

  // The disposer runs from the window's own 'closed' handler, when the window
  // is already destroyed and Electron's webContents getter THROWS. v0.2.12
  // shipped this as an uncaught main-process exception — a modal error dialog
  // on every Windows window close. The fake reproduces the real getter
  // semantics: accessing webContents on a destroyed window must never be
  // reached by the disposer.
  {
    let destroyed = false;
    const destroyedWindow = {
      isDestroyed: () => destroyed,
      get webContents() {
        if (destroyed) throw new TypeError('Object has been destroyed');
        return Object.assign(new EventEmitter(), { reload: () => undefined });
      },
    } as unknown as BrowserWindow;
    const uninstall = installWindowsRendererRecovery(destroyedWindow, 'win32');
    destroyed = true;
    assert.doesNotThrow(uninstall, 'disposing recovery on a closed window must not touch its webContents');
  }
  await rm(userData, { recursive: true, force: true });
}

console.log('\ndesktop.check: ALL PASSED');
