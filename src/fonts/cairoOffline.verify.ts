// Cairo is the bundled Arabic face for the Arabic motion templates: it must be
// registered offline (no system/Google dependency on a render host), expose
// its variable weight range, and shape joined Arabic in Chromium.
import assert from 'node:assert/strict';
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

const html = `<!doctype html>
<html><head><meta charset="utf-8"><link rel="stylesheet" href="/fonts/cairo/cairo.css"></head>
<body><p style="font: 700 32px 'Cairo'">مرحباً بكم OpenChatCut 123</p></body></html>`;
const server = createServer((request, response) => {
  const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
  if (pathname === '/') {
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(html);
    return;
  }
  const prefix = '/fonts/cairo/';
  if (!pathname.startsWith(prefix)) {
    response.writeHead(404).end();
    return;
  }
  const candidate = resolve(fontRoot, pathname.slice(prefix.length));
  if (!candidate.startsWith(`${fontRoot}${sep}`)) {
    response.writeHead(403).end();
    return;
  }
  try {
    const type = extname(candidate) === '.css' ? 'text/css; charset=utf-8' : 'font/woff2';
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
  };
  const evaluateSource = String.raw`(async () => {
    const faces = [];
    document.fonts.forEach((face) => { if (face.family === 'Cairo') faces.push(face); });
    await Promise.all(faces.map((face) => face.load()));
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
    return {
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
} finally {
  if (browser) await browser.close({ silent: true });
  await new Promise<void>((resolveClose, rejectClose) => {
    server.close((error) => error ? rejectClose(error) : resolveClose());
  });
}

console.log('cairoOffline.verify: Chromium loaded bundled Cairo and shaped joined Arabic');
