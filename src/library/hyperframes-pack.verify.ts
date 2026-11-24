// HyperFrames library packs (assets/extensions/packs/hyperframes-pack-1.json and the
// Arabic-first hyperframes-pack-2.json), end to end: registry entry + sha256 →
// provenance/licensing metadata → Extension Center install (installFromUrl with the
// registry sha256, same call as ExtensionDiscover) → persisted pack → pluginTemplates()
// catalog (Tpl shape, select options kept) → server pack store round trip →
// addMotionGraphic → sandboxed template host compile → Remotion render of frames
// 0/mid/last with default props and with Arabic text in every text prop. Batch 2 also
// checks Arabic defaults, Cairo-first stacks, no letter-spacing / per-letter splitting
// on Arabic text, RTL mirroring of side-anchored layouts, Arabic-Indic numerals and
// prop-driven beats.
// npx tsx src/library/hyperframes-pack.verify.ts
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement, type FC } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Thumbnail } from '@remotion/player';
import { extensionStorePlugin } from '../../server/plugins/extension-store';
import { CURRENT_PROJECT_VERSION } from '../../shared/project-version';
import { historyReduce } from '../editor/reduce';
import { buildCommands } from '../editor/storeCommandBuilder';
import type { ProjectDoc, TimelineState } from '../editor/types';
import { isLoadableFontFamily } from '../fonts/googleFontCatalog';
import { collectReferencedFonts } from '../fonts/projectFonts';
import { installFromText, installFromUrl } from '../plugins/install';
import { listPacks, type InstalledPack } from '../plugins/store';
import { pluginAssetId, type PluginMgTemplateItem } from '../plugins/types';
import { validatePack } from '../plugins/validate';
import { prepareTemplate, validateTemplate, type MgComponent, type MgItem } from '../template-host';
import type { Tpl } from '../types';
import { parseRegistry } from './ExtensionCenterModel';
import { pluginTemplates } from './pluginTemplateCatalog';

const PACKS = [{ id: 'hyperframes-pack-1', count: 24 }, { id: 'hyperframes-pack-2', count: 12 }] as const;
const PACK_ID = PACKS[0].id;
const PACK_2 = PACKS[1].id;
const read = (rel: string): string => {
  const bytes = readFileSync(new URL(rel, import.meta.url));
  assert.notEqual(bytes[0], 0xef, `${rel} must not start with a BOM`);
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
};
type HfItem = PluginMgTemplateItem & {
  desc: string;
  source: { project: string; item: string; type: string; path: string; commit: string; license: string; modified: string };
};

const ARABIC = /[\u0600-\u06ff]/;
const licenses = read('../../assets/extensions/LICENSES.md');
const apache = read('../../assets/extensions/LICENSE-Apache-2.0-HyperFrames.txt');
assert.match(apache, /Apache License\s+Version 2\.0, January 2004/);
assert.match(apache, /Copyright 2026 HeyGen, Inc\./);
assert.match(licenses, /Copyright 2026 HeyGen, Inc\./);
assert.match(licenses, /Statement of changes/);
assert.match(licenses, /LICENSE-Apache-2\.0-HyperFrames\.txt/);
assert.match(licenses, /`mg-camcorder-hud`[^\n]*derived from HyperFrames/);
assert.doesNotMatch(read('../editor/initial.ts'), /hyperframes/i, 'the library is installable, not built in');
const registry = parseRegistry(JSON.parse(read('../../assets/extensions/registry.json')));
const realFetch = globalThis.fetch;

// ── 1–4. Registry + provenance, install, catalog mapping, server store (per pack) ────
async function installPack(packId: string, count: number): Promise<{ items: HfItem[]; templates: Tpl[] }> {
  const packText = read(`../../assets/extensions/packs/${packId}.json`);
  const entry = registry.find((e) => e.id === packId);
  assert.ok(entry, `registry.json must list ${packId}`);
  assert.deepEqual(entry.categories, ['MG']);
  assert.equal(entry.url, `/extensions/packs/${packId}.json`);
  assert.equal(entry.sha256, createHash('sha256').update(packText, 'utf8').digest('hex'), `${packId}: registry sha256 must match the pack bytes`);

  const validated = validatePack(JSON.parse(packText));
  assert.ok(validated.ok, `validatePack: ${validated.ok ? '' : validated.errors.join('; ')}`);
  const items = validated.pack.items as HfItem[];
  assert.equal(items.length, count, `${packId}: item count`);
  assert.ok(items.every((item) => item.type === 'mg-template'));
  assert.equal(new Set(items.map((item) => item.id)).size, items.length, 'template ids must be unique');
  assert.match(licenses, new RegExp(`\\| \`${packId}\` \\|[^\\n]*\\| mg-template \\| ${count} \\| Apache-2\\.0`), `${packId}: licensing summary row`);
  for (const item of items) {
    const at = `item ${item.id}`;
    const { source } = item;
    assert.equal(source.project, 'HyperFrames', at);
    assert.equal(source.commit, '1428f87', at);
    assert.equal(source.license, 'Apache-2.0', at);
    assert.ok(source.type === 'block' || source.type === 'component', at);
    assert.equal(source.path, `registry/${source.type}s/${source.item}/`, at);
    assert.match(source.modified, /re-implemented as a Remotion React template/, at);
    assert.ok(ARABIC.test(item.name) && /[A-Za-z]/.test(item.name), `${at}: name must be Arabic + English`);
    assert.ok(ARABIC.test(item.desc), `${at}: desc must be Arabic`);
    assert.ok(licenses.includes(`| \`${item.id}\` | \`${source.item}\` |`), `${at}: LICENSES.md must attribute it`);
    assert.deepEqual(Object.keys(item.props ?? {}), (item.propSchema ?? []).map((spec) => spec.key), `${at}: props/propSchema keys`);
    for (const spec of item.propSchema ?? []) {
      assert.deepEqual(spec.defaultValue, item.props?.[spec.key], `${at}: ${spec.key} default`);
      if (spec.type === 'select') {
        const values = (spec.options ?? []).map((o) => (typeof o === 'string' ? o : o.value));
        assert.ok(values.includes(String(spec.defaultValue)), `${at}: ${spec.key} default must be an option`);
      }
    }
  }

  const mismatch = await installFromText(packText, { sha256: 'f'.repeat(64) });
  assert.equal(mismatch.ok, false, 'a sha256 mismatch must refuse to install');
  globalThis.fetch = (async (input: string | URL | Request) => (
    String(input) === entry.url ? new Response(packText) : new Response('missing', { status: 404 })
  )) as typeof fetch;
  let installed: InstalledPack;
  try {
    const result = await installFromUrl(entry.url, { sha256: entry.sha256, source: { kind: 'registry', url: entry.url, sha256: entry.sha256 } });
    assert.ok(result.ok, `installFromUrl: ${result.ok ? '' : result.errors.join('; ')}`);
    installed = result.pack;
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(installed.source?.kind, 'registry');
  const listed = (await listPacks()).find((pack) => pack.id === packId);
  assert.ok(listed?.enabled, 'installed pack must be persisted and enabled');

  const templates = pluginTemplates([listed]);
  assert.equal(templates.length, items.length);
  templates.forEach((tpl, index) => {
    const item = items[index];
    const at = `template ${tpl.id}`;
    assert.equal(tpl.id, pluginAssetId(packId, item.id), at);
    for (const key of ['id', 'name', 'category', 'description', 'code'] as const) assert.equal(typeof tpl[key], 'string', `${at}: ${key}`);
    for (const key of ['width', 'height', 'fps', 'durationInFrames'] as const) assert.ok(Number.isInteger(tpl[key]) && tpl[key] > 0, `${at}: ${key}`);
    assert.equal(tpl.fps, 30, at);
    assert.equal(tpl.thumb, null, at);
    assert.ok(item.category, `${at}: pack item must carry a library category`);
    assert.equal(tpl.category, item.category, `${at}: pack category must reach the catalog (not the 扩展 fallback)`);
    assert.deepEqual([tpl.width, tpl.height, tpl.durationInFrames, tpl.description], [item.width, item.height, item.durationInFrames, item.desc], at);
    assert.deepEqual(tpl.props, item.props, at);
    assert.deepEqual(tpl.propSchema, item.propSchema, `${at}: propSchema (incl. select options) must survive the mapping`);
  });

  type Middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => void;
  const storeRoot = await mkdtemp(join(tmpdir(), 'openchatcut-hf-pack-'));
  let middleware: Middleware | null = null;
  (extensionStorePlugin({ rootDir: storeRoot }).configureServer as (server: unknown) => void)({
    middlewares: { use(_path: string, handler: Middleware) { middleware = handler; } },
    config: { logger: { error() {} } },
  });
  const server = createServer((req, res) => {
    req.url = (req.url ?? '/').replace(/^\/api\/plugins/, '') || '/';
    middleware?.(req, res, () => { res.statusCode = 404; res.end(); });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const base = `http://127.0.0.1:${address.port}/api/plugins`;
    const put = await realFetch(`${base}/${packId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(listed) });
    assert.equal(put.status, 200, 'the pack store must accept the installed pack');
    const stored = ((await (await realFetch(base)).json()) as { packs: unknown[] }).packs[0];
    assert.ok(validatePack(stored).ok);
    assert.deepEqual(pluginTemplates([stored as InstalledPack]), templates, 'the on-disk copy must map to the same templates');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(storeRoot, { recursive: true, force: true });
  }
  return { items, templates };
}

const [pack1, pack2] = [await installPack(PACKS[0].id, PACKS[0].count), await installPack(PACKS[1].id, PACKS[1].count)];
const badOptions = JSON.parse(read(`../../assets/extensions/packs/${PACK_ID}.json`)) as { items: Array<{ propSchema: Array<Record<string, unknown>> }> };
badOptions.items[0].propSchema[0].options = [{ label: 1 }];
assert.equal(validatePack(badOptions).ok, false, 'malformed select options must be rejected');

// The library UI must have a label for every batch 2 category (pack-install-guard covers part 1).
const browser = read('./TemplateBrowser.tsx');
const labelBlock = browser.slice(browser.indexOf('const CAT_LABEL'), browser.indexOf('};', browser.indexOf('const CAT_LABEL')));
const known = new Set([...labelBlock.matchAll(/^\s*'?([^':\s]+)'?\s*:/gm)].map((m) => m[1]));
for (const item of pack2.items) assert.ok(known.has(item.category ?? ''), `${item.id}: category "${item.category}" has no library label`);

// ── 5. Timeline + sandbox compile + render (default and Arabic text) ────────────────
const render = (component: MgComponent, tpl: Tpl, props: Record<string, unknown>, frame: number): string => {
  const errors: unknown[] = [];
  const Probe: FC<Record<string, unknown>> = (input) => {
    try {
      return component(input as { item: MgItem });
    } catch (error) {
      errors.push(error);
      throw error;
    }
  };
  const html = renderToStaticMarkup(createElement(Thumbnail, {
    component: Probe,
    compositionWidth: tpl.width,
    compositionHeight: tpl.height,
    durationInFrames: tpl.durationInFrames,
    fps: tpl.fps,
    frameToDisplay: frame,
    inputProps: { item: { props, width: tpl.width, height: tpl.height } },
  }));
  if (errors.length) throw errors[0];
  return html;
};
const WORDS = ['مرحبا', 'بكم', 'في', 'قناة', 'صناعة', 'المحتوى', 'العربي', 'اليوم', 'نبدأ', 'رحلة', 'جديدة', 'معاً'];
const wordFor = (latin: string) => WORDS[[...latin.toLowerCase()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % WORDS.length];
// Latin words → Arabic, digits/punctuation kept, so structured text (lists, "label:value", emphasis words) stays meaningful.
const arabize = (value: string) => value.replace(/[A-Za-z]+/g, wordFor);
const project = (): ProjectDoc => ({
  version: CURRENT_PROJECT_VERSION,
  activeTimelineId: 'timeline',
  assets: [],
  mediaFolders: [],
  timelines: [{ id: 'timeline', name: 'hf', order: 0, fps: 30, width: 1920, height: 1080, items: [], selectedId: null, tracks: {}, trackOrder: [] }],
});
const FONT_STACK = /font(?:Family|-family)\s*[:=]\s*['"]([^'"]+)['"]/gi;
const batch2 = new Set(pack2.templates.map((tpl) => tpl.id));
const components = new Map<string, MgComponent>();

for (const tpl of [...pack1.templates, ...pack2.templates]) {
  const at = `template ${tpl.id}`;
  let history = { past: [] as ProjectDoc[], present: project(), future: [] as ProjectDoc[] };
  buildCommands((action) => { history = historyReduce(history, action); }, () => history.present).addMotionGraphic(tpl);
  const clip = history.present.timelines[0].items[0];
  assert.equal(clip?.kind, 'motion-graphic', `${at}: added to the timeline`);
  assert.equal(clip.code, tpl.code, at);
  assert.deepEqual(clip.props, tpl.props, at);
  assert.deepEqual([clip.width, clip.height, clip.durationInFrames], [tpl.width, tpl.height, tpl.durationInFrames], at);
  const fonts = collectReferencedFonts({ items: [clip] } as unknown as TimelineState, { captions: null });
  // The editor's font scanner must see each declared stack (so catalog fonts load), and every
  // family must pass the export font gate.
  assert.equal(fonts.length > 0, /fontFamily/.test(clip.code ?? ''), `${at}: declared font stacks must be discoverable`);
  assert.ok(fonts.every(isLoadableFontFamily), `${at}: fonts must load without the export fallback gate (${fonts.join(', ')})`);
  // A stack led by a Latin web font must hand Arabic glyphs to the bundled Cairo
  // before any system font, so Arabic shapes the same on every render host.
  for (const stack of (clip.code ?? '').matchAll(/'((?:Inter|Montserrat|Archivo Black|Anton|Space Mono),[^']*)'/g)) {
    const faces = stack[1].split(',').map((name) => name.trim());
    const cairo = faces.indexOf('Cairo');
    assert.ok(cairo > 0, `${at}: "${stack[1]}" must include Cairo for Arabic`);
    assert.ok(faces.slice(0, cairo).every((face) => !/Segoe UI|Arial|monospace|system-ui/.test(face)), `${at}: Cairo must precede system fonts in "${stack[1]}"`);
  }
  // Batch 2 is Arabic-first: every declared stack leads with Cairo.
  if (batch2.has(tpl.id)) {
    for (const stack of (clip.code ?? '').matchAll(FONT_STACK)) assert.equal(stack[1].split(',')[0].trim(), 'Cairo', `${at}: Cairo must lead "${stack[1]}"`);
  }

  validateTemplate(clip.code ?? '');
  const component = await prepareTemplate(clip.code ?? '');
  components.set(tpl.id, component);
  const frames = [0, Math.floor(tpl.durationInFrames / 2), tpl.durationInFrames - 1];
  const markup = frames.map((frame) => render(component, tpl, clip.props ?? {}, frame));
  for (const html of markup) {
    assert.ok(html.length > 400, `${at}: rendered markup is unexpectedly empty`);
    assert.ok(!html.includes('NaN'), `${at}: rendered NaN into styles`);
  }
  // (+3 frames: a beat-synced template can sit at rest exactly on a beat that falls mid-clip.)
  assert.ok(markup[0] !== markup[1] || markup[0] !== render(component, tpl, clip.props ?? {}, frames[1] + 3), `${at}: frame 0 and the middle frame should differ (animation)`);
  assert.ok(render(component, tpl, {}, frames[1]).length > 400, `${at}: empty props must fall back to defaults`);
  if (batch2.has(tpl.id) && tpl.propSchema.some((spec) => spec.type === 'text' && ARABIC.test(String(tpl.props[spec.key])))) {
    assert.match(markup.join('\n'), /direction:rtl/, `${at}: Arabic defaults must be laid out right-to-left`);
  }

  const textKeys = tpl.propSchema.filter((spec) => spec.type === 'text' && typeof tpl.props[spec.key] === 'string' && /[A-Za-z]/.test(String(tpl.props[spec.key]))).map((spec) => spec.key);
  if (!textKeys.length) continue;
  const arabicProps = { ...tpl.props, ...Object.fromEntries(textKeys.map((key) => [key, arabize(String(tpl.props[key]))])) };
  const arabic = frames.map((frame) => render(component, tpl, arabicProps, frame)).join('\n');
  assert.ok(!arabic.includes('NaN'), `${at}: Arabic props rendered NaN`);
  assert.ok(ARABIC.test(arabic.replace(/<[^>]*>/g, '')), `${at}: Arabic text must render`);
  assert.match(arabic, /direction:rtl/, `${at}: Arabic text must be laid out right-to-left`);
}

// No wall-clock CSS animation or unseeded randomness anywhere: headless frames must depend on the frame only.
for (const tpl of [...pack1.templates, ...pack2.templates]) {
  assert.doesNotMatch(tpl.code, /\btransition\s*:|\banimation\s*:|transition(?:Duration|Property|Delay)/, `${tpl.id}: CSS transitions/animations are not frame-driven`);
  assert.doesNotMatch(tpl.code, /\bDate\b|Math\.random/, `${tpl.id}: Date / Math.random make frames non-deterministic`);
}

// News ticker: the top row (live badge, headline, time pill) mirrors on an Arabic
// headline and the crawl row (label, crawl) on Arabic items; Latin keeps LTR.
const ticker = pack1.templates.find((tpl) => tpl.id === pluginAssetId(PACK_ID, 'hf-news-ticker'))!;
const tickerComponent = await prepareTemplate(ticker.code);
const arabicTicker = {
  ...ticker.props,
  liveLabel: 'مباشر', deskLabel: 'المكتب الدولي', label: 'عاجل', time: '09:41 بتوقيت غرينتش',
  headline: 'أدوات الفيديو الذكية تنتقل من النموذج الأولي إلى الإنتاج', highlight: 'النموذج الأولي',
  items: 'فرق المحتوى تختصر دورات الإطلاق بنسبة [38%] | طوابير التصيير تنتهي في أقل من [2 د]',
};
const badgeShift = (html: string): number => {
  const tag = (html.match(/<div style="width:294px;flex-shrink:0;display:flex;flex-direction:row[^"]*"/) ?? [''])[0];
  const shift = /translateX\((-?[\d.e-]+)px\)/.exec(tag);
  assert.ok(shift, 'live badge must be found');
  return Number(shift[1]);
};
const tickerTop = (html: string) => (html.match(/position:relative;height:126px;display:flex;flex-direction:([a-z-]+)/) ?? [])[1];
const tickerCrawl = (html: string) => (html.match(/position:relative;height:90px;display:flex;flex-direction:([a-z-]+)/) ?? [])[1];
for (const frame of [6, 60]) {
  const latin = render(tickerComponent, ticker, ticker.props, frame);
  const arabic = render(tickerComponent, ticker, arabicTicker, frame);
  assert.equal(tickerTop(latin), 'row', `frame ${frame}: Latin top row runs left-to-right`);
  assert.equal(tickerTop(arabic), 'row-reverse', `frame ${frame}: Arabic top row puts the live badge on the right`);
  assert.equal(tickerCrawl(latin), 'row');
  assert.equal(tickerCrawl(arabic), 'row-reverse', `frame ${frame}: Arabic crawl row puts the label on the right`);
  assert.match(latin, /top:25px;right:38px/, 'Latin time pill sits top-right');
  assert.match(arabic, /top:25px;left:38px/, 'Arabic time pill sits top-left, clear of the headline start');
  assert.match(latin, /width:294px;flex-shrink:0;display:flex;flex-direction:row;[^"]*inset -1px 0 0/);
  assert.match(arabic, /width:294px;flex-shrink:0;display:flex;flex-direction:row-reverse;[^"]*inset 1px 0 0/, 'Arabic badge: dot on the right, inner edge on the left');
  assert.match(latin, /border-right:1px solid rgba\(255,255,255,0.14\)/);
  assert.match(arabic, /border-left:1px solid rgba\(255,255,255,0.14\)/);
  assert.match(arabic, /direction:rtl/);
  // An over-long Arabic headline is clipped at its end (left), never its first words.
  assert.match(arabic, /flex:1;display:flex;direction:rtl;align-items:center;overflow:hidden/);
  assert.match(latin, /flex:1;display:flex;direction:ltr;align-items:center;overflow:hidden/);
}
const latinEntry = badgeShift(render(tickerComponent, ticker, ticker.props, 6));
const arabicEntry = badgeShift(render(tickerComponent, ticker, arabicTicker, 6));
assert.ok(latinEntry < 0 && arabicEntry > 0 && Math.abs(latinEntry + arabicEntry) < 1e-9, `badge slides in from its own side (${latinEntry} / ${arabicEntry})`);

// ── 6. Batch 2: Arabic-first text, mirroring, numerals, beats ───────────────────────
const AR_LETTER = /[\u0620-\u064a\u066e-\u06d3\u06d5\u06fa-\u06ff]/;
type Style = Record<string, string>;
const styleOf = (attrs: string): Style => Object.fromEntries(((/style="([^"]*)"/.exec(attrs) ?? [])[1] ?? '').split(';').filter(Boolean).map((rule) => {
  const colon = rule.indexOf(':');
  return [rule.slice(0, colon).trim(), rule.slice(colon + 1).trim()];
}));
const VOID = new Set(['br', 'img', 'hr', 'input', 'meta', 'link']);
/** Walks static markup; for every text run with Arabic letters checks the inherited letter-spacing and direction. */
function arabicTextIssues(html: string): string[] {
  const stack: Style[] = [];
  const issues: string[] = [];
  let singleLetters = 0;
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)([^>]*?)(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) {
      const textRun = m[5];
      if (!AR_LETTER.test(textRun)) continue;
      const near = (prop: string) => [...stack].reverse().find((s) => prop in s);
      const spacing = near('letter-spacing')?.['letter-spacing'];
      if (spacing && !/^(0(px|em)?|normal)$/.test(spacing)) issues.push(`letter-spacing ${spacing} on "${textRun}"`);
      const dir = near('direction');
      if (dir?.direction !== 'rtl') issues.push(`direction ${dir?.direction ?? 'unset'} on "${textRun}"`);
      else if (dir['unicode-bidi'] !== 'plaintext') issues.push(`unicode-bidi ${dir['unicode-bidi'] ?? 'unset'} with direction:rtl on "${textRun}"`);
      if (/^[\u0620-\u06ff][\u064b-\u065f\u0670]*$/.test(textRun.trim())) singleLetters += 1;
    } else if (m[2]) {
      if (m[1]) stack.pop();
      else if (!m[4] && !VOID.has(m[2].toLowerCase())) stack.push(styleOf(m[3]));
    }
  }
  if (singleLetters > 1) issues.push(`${singleLetters} single-letter Arabic runs (per-letter splitting breaks joining)`);
  return issues;
}
const tpl2 = (id: string): Tpl => {
  const tpl = pack2.templates.find((t) => t.id === pluginAssetId(PACK_2, id));
  assert.ok(tpl, `${id} must be in ${PACK_2}`);
  return tpl;
};
const draw = (id: string, props: Record<string, unknown>, frame?: number): string => {
  const tpl = tpl2(id);
  return render(components.get(tpl.id)!, tpl, { ...tpl.props, ...props }, frame ?? tpl.durationInFrames - 1);
};
const visibleText = (html: string) => html.replace(/<[^>]*>/g, ' ');

for (const tpl of pack2.templates) {
  const at = tpl.id;
  // Egyptian Arabic defaults; only handles (@…) stay Latin.
  const texts = tpl.propSchema.filter((spec) => spec.type === 'text');
  for (const spec of texts) {
    const value = String(tpl.props[spec.key]);
    if (/[A-Za-z]/.test(value)) assert.match(value, /^@[\w.]+$/, `${at}: ${spec.key} default "${value}" must be Arabic (only handles stay Latin)`);
  }
  const wordy = texts.filter((spec) => /\p{L}/u.test(String(tpl.props[spec.key])));
  if (wordy.length) assert.ok(wordy.some((spec) => AR_LETTER.test(String(tpl.props[spec.key]))), `${at}: needs an Arabic default text`);
  for (const frame of [Math.floor(tpl.durationInFrames / 2), tpl.durationInFrames - 1]) {
    assert.deepEqual(arabicTextIssues(render(components.get(tpl.id)!, tpl, tpl.props, frame)), [], `${at} @${frame}: Arabic text must be RTL, plaintext-bidi, unspaced and whole-word`);
  }
}

// Side-anchored layouts mirror: Arabic → right-anchored, Latin → left, `side` overrides.
const latinize = (value: string) => value.replace(/[\u0620-\u064a\u066e-\u06d3\u06d5\u06fa-\u06ff\u064b-\u065f\u0670]+/g, 'Word');
const sideOf = (html: string) => (/data-hf-side="(left|right)"/.exec(html) ?? [])[1];
const stripSide = (html: string) => html.replace(/data-hf-side="(left|right)"/g, '');
for (const id of ['hf-beat-timeline', 'hf-testimonial-card', 'hf-x-follow-card', 'hf-bar-chart-race', 'hf-before-after-wipe', 'hf-comparison-split']) {
  const tpl = tpl2(id);
  assert.ok(tpl.propSchema.some((spec) => spec.key === 'side' && spec.type === 'select'), `${id}: side override`);
  const latinProps = Object.fromEntries(tpl.propSchema.filter((spec) => spec.type === 'text').map((spec) => [spec.key, latinize(String(tpl.props[spec.key]))]));
  const arabic = draw(id, {});
  const latin = draw(id, latinProps);
  const forcedLeft = draw(id, { side: 'left' });
  assert.equal(sideOf(arabic), 'right', `${id}: Arabic defaults anchor right`);
  assert.equal(sideOf(latin), 'left', `${id}: Latin text anchors left`);
  assert.equal(sideOf(forcedLeft), 'left', `${id}: side=left overrides the text direction`);
  assert.equal(sideOf(draw(id, { ...latinProps, side: 'right' })), 'right', `${id}: side=right overrides Latin text`);
  assert.notEqual(stripSide(arabic), stripSide(forcedLeft), `${id}: mirroring must change the layout, not only the marker`);
}
assert.match(draw('hf-bar-chart-race', {}), /right:400px/, 'Arabic race bars grow from the right');
assert.match(draw('hf-bar-chart-race', { side: 'left' }), /left:400px/, 'LTR race bars grow from the left');
assert.match(draw('hf-before-after-wipe', {}), /clip-path:inset\(0 0 0 50%\)/, 'Arabic wipe reveals "after" from the right');
assert.match(draw('hf-before-after-wipe', { side: 'left' }), /clip-path:inset\(0 50% 0 0\)/, 'LTR wipe reveals "after" from the left');

// Counters (and every template with numbers) offer Arabic-Indic numerals.
const withNumerals = pack2.templates.filter((tpl) => tpl.propSchema.some((spec) => spec.key === 'numerals'));
for (const id of ['hf-number-wheel', 'hf-slot-machine-roll', 'hf-mk-usage-arc', 'hf-bar-chart-race']) {
  assert.ok(withNumerals.some((tpl) => tpl.id === pluginAssetId(PACK_2, id)), `${id}: counters need a numerals option`);
}
for (const tpl of withNumerals) {
  const id = tpl.id.slice(tpl.id.lastIndexOf('hf-'));
  const spec = tpl.propSchema.find((s) => s.key === 'numerals')!;
  assert.deepEqual((spec.options ?? []).map((o) => (typeof o === 'string' ? o : o.value)), ['latin', 'arabic'], `${id}: numerals options`);
  const arabicDigits = visibleText(draw(id, { numerals: 'arabic' }));
  const latinDigits = visibleText(draw(id, { numerals: 'latin' }));
  assert.ok(/[٠-٩]/.test(arabicDigits) && !/[0-9]/.test(arabicDigits), `${id}: numerals=arabic must show only Arabic-Indic digits`);
  assert.ok(/[0-9]/.test(latinDigits) && !/[٠-٩]/.test(latinDigits), `${id}: numerals=latin must show only Latin digits`);
}
assert.match(visibleText(draw('hf-number-wheel', { numerals: 'arabic' })), /٬/, 'Arabic thousands separator');
// Arabic slot results roll per word, never per letter.
const slotWords = draw('hf-slot-machine-roll', { result: 'مبروك يا بطل' });
assert.deepEqual(arabicTextIssues(slotWords), [], 'Arabic slot reels keep words whole');
for (const word of ['مبروك', 'يا', 'بطل']) assert.ok(slotWords.includes(`>${word}<`), `slot reel for "${word}"`);

// Beats are prop-driven: explicit times (Arabic-Indic accepted), else a bpm grid, else one hit at offset.
const beatFrame = 33; // 1.1 s
const hitAt = (props: Record<string, unknown>) => draw('hf-beat-accent', props, beatFrame);
assert.notEqual(hitAt({ beats: '1' }), hitAt({ beats: '2' }), 'beat-accent follows the beats prop');
assert.equal(hitAt({ beats: '١٫٠' }), hitAt({ beats: '1.0' }), 'Arabic-Indic beat times are accepted');
assert.equal(hitAt({ beats: '', bpm: 60, offset: 1 }), hitAt({ beats: '1, 2, 3' }), 'bpm grid from the offset');
assert.equal(hitAt({ beats: '', bpm: 0, offset: 1 }), hitAt({ beats: '1' }), 'no beats and no bpm → one hit at the offset');
const pulse = (beats: string, frame: number) => draw('hf-beat-pulse-background', { beats }, frame);
assert.notEqual(pulse('1', 32), pulse('1', 50), 'the glow pulses on a beat and decays after it');
assert.equal(pulse('', 45), draw('hf-beat-pulse-background', { beats: '0.5, 1, 1.5, 2, 2.5, 3, 3.5' }, 45), 'default bpm 120 grid from 0.5 s matches upstream cues');
assert.match(visibleText(draw('hf-beat-timeline', { beats: '0, 0.5, 1, 1.5' })), /1\.50 ث/, 'timeline cues come from the beats prop');

// Negative controls: a throwing template must surface, and the Arabic walker must flag spaced / split / LTR text.
const broken = await prepareTemplate('const Broken = ({ item }) => { throw new Error("boom"); };');
assert.throws(() => render(broken, pack1.templates[0], {}, 0), /boom/);
assert.equal(arabicTextIssues('<div style="direction:rtl;unicode-bidi:plaintext;letter-spacing:0.1em">مرحبا</div>').length, 1);
assert.equal(arabicTextIssues('<div style="direction:rtl;unicode-bidi:plaintext"><span>م</span><span>ر</span></div>').length, 1);
assert.equal(arabicTextIssues('<div style="direction:ltr">مرحبا</div>').length, 1);
assert.deepEqual(arabicTextIssues('<div style="direction:rtl;unicode-bidi:plaintext;letter-spacing:0">مرحبا<br/></div>'), []);

console.log(`hyperframes-pack.verify: ${pack1.templates.length} + ${pack2.templates.length} HyperFrames templates install from the registry, map to Tpl, persist, land on the timeline and render (frames 0/mid/last, default + Arabic); batch 2 passes Arabic-first, mirroring, numerals and beat checks`);
