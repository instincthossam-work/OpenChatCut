// Cairo is the bundled Arabic face for the Arabic motion templates: it must be
// registered offline (no system/Google dependency on a render host), expose
// its variable weight range, and shape joined Arabic in Chromium.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser, type HeadlessBrowser } from '@remotion/renderer';
import { FONT_CATALOG, isLoadableFontFamily } from './googleFontCatalog';
import { findLocalFont } from './localFonts';

const localFace = findLocalFont('Cairo');
assert.ok(localFace, 'Cairo must resolve to an offline bundled face');
assert.equal(localFace.family, 'Cairo');
assert.equal(findLocalFont('Cairo Variable'), localFace, 'the Fontsource family name must resolve too');
assert.equal(localFace.stylesheet, '/fonts/cairo/cairo.css');
assert.deepEqual(localFace.weightRange, [200, 1000]);
assert.ok(isLoadableFontFamily('Cairo'), 'the export font gate must treat Cairo as loadable');

const catalogEntries = FONT_CATALOG.filter((entry) => entry.family === 'Cairo');
assert.equal(catalogEntries.length, 1, 'the font catalog must not expose duplicate remote and local entries');
assert.equal(catalogEntries[0]?.source, 'bundled');

const fontRoot = resolve(fileURLToPath(new URL('../../assets/fonts/cairo/', import.meta.url)));
const license = readFileSync(resolve(fontRoot, 'Cairo-License.txt'), 'utf8');
assert.match(license, /Copyright 2009 The Cairo Project Authors/);
assert.match(license, /SIL Open Font License, Version 1\.1/);
const sums = readFileSync(resolve(fontRoot, 'SHA256SUMS'), 'utf8');
for (const file of ['cairo.css', 'files/cairo-arabic-wght-normal.woff2', 'files/cairo-latin-wght-normal.woff2']) {
  assert.match(sums, new RegExp(`[0-9a-f]{64}  ${file.replace('.', '\\.')}\\n`), `SHA256SUMS must list ${file}`);
}

// Tajawal uses the exact upstream static TrueType faces; the bundled font
// path, picker catalog, and render gate must all agree before styling.
const tajawal = findLocalFont('Tajawal');
assert.ok(tajawal);
assert.equal(findLocalFont('تجوال'), tajawal);
assert.equal(tajawal.stylesheet, '/fonts/tajawal/tajawal.css');
assert.ok(isLoadableFontFamily('Tajawal'));
const tjCatalog = FONT_CATALOG.filter((entry) => entry.family === 'Tajawal');
assert.equal(tjCatalog.length, 1);
assert.equal(tjCatalog[0]?.source, 'bundled');
const tjRoot = resolve(fontRoot, '../tajawal');
assert.match(readFileSync(resolve(tjRoot, 'OFL.txt'), 'utf8'), /SIL Open Font License, Version 1\.1/);
for (const [name, expected] of [
  ['Tajawal-Regular.ttf', '6882892da3e03527d5db2bbab3b48bde6ef2e878a43f522d1a4eebda90010a19'],
  ['Tajawal-Bold.ttf', '0342ab6b74b6bd1b4b5bf7beda45a9734a2b3147a31e8a3a45b6a3417a52d9d7'],
]) {
  assert.equal(createHash('sha256').update(readFileSync(resolve(tjRoot, name!))).digest('hex'), expected);
}

const html = `<!doctype html>
<html><head><meta charset="utf-8"><link rel="stylesheet" href="/fonts/cairo/cairo.css"><link rel="stylesheet" href="/fonts/tajawal/tajawal.css"></head>
<body><p style="font: 700 32px 'Cairo'">مرحباً بكم OpenChatCut 123</p></body></html>`;
const server = createServer((request, response) => {
  const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
  if (pathname === '/') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(html);
    return;
  }
  const prefix = pathname.startsWith('/fonts/tajawal/') ? '/fonts/tajawal/' : '/fonts/cairo/';
  const root = prefix === '/fonts/tajawal/' ? tjRoot : fontRoot;
  if (!pathname.startsWith(prefix)) {
    response.writeHead(404).end();
    return;
  }
  const candidate = resolve(root, pathname.slice(prefix.length));
  if (!candidate.startsWith(`${root}${sep}`)) {
    response.writeHead(403).end();
    return;
  }
  try {
    const type = extname(candidate) === '.css' ? 'text/css; charset=utf-8' : extname(candidate) === '.ttf' ? 'font/ttf' : 'font/woff2';
    response.writeHead(200, { 'Content-Type': type });
    response.end(readFileSync(candidate));
  } catch {
    response.writeHead(404).end();
  }
});

await new Promise<void>((resolveListen, rejectListen) => {
  server.once('error', rejectListen);
  server.listen(0, '127.0.0.1', resolveListen);
});
const address = server.address();
assert.ok(address && typeof address !== 'string');

let browser: HeadlessBrowser | undefined;
try {
  browser = await openBrowser('chrome', { logLevel: 'error' });
  const page = await browser.newPage({
    context: () => null,
    logLevel: 'error',
    indent: false,
    pageIndex: 0,
    onBrowserLog: null,
    onLog: () => undefined,
  });
  await page.goto({ url: `http://127.0.0.1:${address.port}/`, timeout: 30_000 });
  type BrowserObservation = {
    faceCount: number;
    weights: string[];
    arabicLoaded: boolean;
    joinedWidth: number;
    isolatedWidth: number;
    cairoRaster: string;
    fallbackRaster: string;
    tajawalCount: number;
    tajawalWeights: string[];
    tajawalArabicLoaded: boolean;
    tajawalJoinedWidth: number;
    tajawalIsolatedWidth: number;
    tajawalRaster: string;
  };
  const evaluateSource = String.raw`(async () => {
    const faces = [];
    document.fonts.forEach((face) => { if (face.family === 'Cairo') faces.push(face); });
    await Promise.all(faces.map((face) => face.load()));
    const tajFaces = [];
    document.fonts.forEach((face) => { if (face.family === 'Tajawal') tajFaces.push(face); });
    await Promise.all(tajFaces.map((face) => face.load()));
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 120;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('2D canvas unavailable');
    context.font = '700 56px "Cairo"';
    const joinedWidth = context.measureText('بببب').width;
    const isolatedWidth = context.measureText('ب').width * 4;
    const raster = (font) => {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.font = font;
      context.fillText('مرحباً بكم في قناتنا', 8, 80);
      return canvas.toDataURL('image/png');
    };
    context.font = '700 56px "Tajawal"';
    const tjJoinedWidth = context.measureText('بببب').width;
    const tjIsolatedWidth = context.measureText('ب').width * 4;
    return {
      tajawalCount: tajFaces.length,
      tajawalWeights: tajFaces.map(face => face.weight).sort(),
      tajawalArabicLoaded: document.fonts.check('700 32px "Tajawal"', 'مرحباً OpenChatCut 123'),
      tajawalJoinedWidth: tjJoinedWidth,
      tajawalIsolatedWidth: tjIsolatedWidth,
      tajawalRaster: raster('700 56px "Tajawal", serif'),
      faceCount: faces.length,
      weights: [...new Set(faces.map((face) => face.weight))],
      arabicLoaded: document.fonts.check('700 32px "Cairo"', 'مرحباً'),
      joinedWidth,
      isolatedWidth,
      cairoRaster: raster('700 56px "Cairo", serif'),
      fallbackRaster: raster('700 56px serif'),
    };
  })()`;
  const evaluateString = page.evaluate as unknown as
    <T>(pageFunction: string) => Promise<T>;
  const observed = await evaluateString.call(page, evaluateSource) as BrowserObservation;
  assert.equal(observed.faceCount, 3, 'the Arabic, Latin and Latin Ext shards must register');
  assert.deepEqual(observed.weights, ['200 1000']);
  assert.equal(observed.arabicLoaded, true, 'Chromium must load the Arabic shard');
  assert.ok(
    observed.joinedWidth < observed.isolatedWidth * 0.8,
    `Arabic must shape as joined forms (joined ${observed.joinedWidth} vs isolated ${observed.isolatedWidth})`,
  );
  assert.notEqual(observed.cairoRaster, observed.fallbackRaster, 'Arabic must render with Cairo, not the fallback face');
  assert.equal(observed.tajawalCount, 2, 'two Tajawal faces must register');
  assert.deepEqual(observed.tajawalWeights, ['400', '700']);
  assert.equal(observed.tajawalArabicLoaded, true);
  assert.ok(observed.tajawalJoinedWidth < observed.tajawalIsolatedWidth * 0.8, 'Tajawal Arabic must shape as joined forms');
  assert.notEqual(observed.tajawalRaster, observed.fallbackRaster, 'Tajawal must render differently from fallback');
  assert.notEqual(observed.tajawalRaster, observed.cairoRaster, 'Tajawal must not silently use Cairo');
} finally {
  if (browser) await browser.close({ silent: true });
  await new Promise<void>((resolveClose, rejectClose) => {
    server.close((error) => error ? rejectClose(error) : resolveClose());
  });
}

console.log('cairoOffline.verify: Chromium loaded bundled Cairo and Tajawal and shaped joined Arabic');
