// Locale-formatted dates/numbers/sorting must follow the UI language, never
// the OS/browser language: bare toLocaleString()/toLocaleDateString() and a
// hardcoded 'zh-CN' collation used to leak through in a handful of surfaces
// (caption style names, agent log/inspector times, xAI expiry, installed
// extensions, model capability numbers, version names, media name sort).
// This guard scans the UI source so they cannot come back, and pins the
// format helpers' behavior per locale (Arabic keeps Latin digits).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { MediaAsset } from '../editor/types';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const FORMATTERS = new Set(['src/i18n/locale.ts', 'src/i18n/numberFormat.ts']);
const offenders: string[] = [];
for (const file of walk(SRC)) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (!/\.tsx?$/.test(rel) || /\.verify\.tsx?$/.test(rel)) continue;
  if (rel.startsWith('src/i18n/dict/')) continue; // dictionary copy, not code
  const source = fs.readFileSync(file, 'utf8');
  // locale.ts and numberFormat.ts are the i18n formatting layer itself: the
  // first owns Intl for the interface, the second pins Latin digits on top of it.
  // Every other file must call them instead of formatting on its own.
  if (!FORMATTERS.has(rel) && /\.toLocale(String|DateString|TimeString)\s*\(/.test(source)) {
    offenders.push(`${rel}: bare toLocale*() — use formatLocaleDateTime/Date/Number from i18n/locale`);
  }
  if (/\.localeCompare\([^,()]+,\s*['"][a-z]{2}(?:-[A-Za-z0-9]+)*['"]\s*\)/.test(source)) {
    offenders.push(`${rel}: localeCompare with a hardcoded language — pass localeTag()`);
  }
  for (const match of source.matchAll(/aria-label="([^"]+)"/g)) {
    // Brand name, not translatable copy.
    if (match[1] !== 'OpenChatCut') {
      offenders.push(`${rel}: raw aria-label="${match[1]}" — route it through t()`);
    }
  }
}
assert.deepEqual(offenders, [], `locale formatting residues:\n${offenders.join('\n')}`);

// Runtime behavior of the helpers.
const documentElement = { lang: 'en', dir: 'ltr' };
let persistedLocale = 'ar';
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: () => persistedLocale,
    setItem: (_key: string, value: string) => { persistedLocale = value; },
  },
});
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: { documentElement },
});

const {
  setLocale, localeTag, formatLocaleDate, formatLocaleDateTime, formatLocaleNumber,
} = await import('./locale');
const { filterMediaAssets } = await import('../media/mediaPoolFilter');

const when = new Date(2026, 11, 30, 13, 5, 0).getTime();

setLocale('ar');
assert.equal(localeTag(), 'ar-u-nu-latn');
assert.equal(formatLocaleNumber(1234567), '1,234,567', 'Arabic UI keeps Latin digits');
assert.match(formatLocaleDate(when), /2026/, 'Arabic date uses Latin digits');
assert.doesNotMatch(formatLocaleDateTime(when), /[٠-٩]/, 'no Arabic-Indic digits in Arabic date-time');

setLocale('zh');
assert.equal(localeTag(), 'zh-CN');
assert.match(formatLocaleDate(when), /2026/);

setLocale('en');
assert.equal(localeTag(), 'en');
assert.equal(formatLocaleNumber(1234567), '1,234,567');

setLocale('it');
assert.equal(formatLocaleNumber(1234567), '1.234.567', 'Italian grouping follows the UI language');

setLocale('ru');
assert.equal(localeTag(), 'ru');

// Media name sort collates in the UI language (Arabic names in Arabic order).
setLocale('ar');
const asset = (id: string, name: string): MediaAsset => ({
  id, name, kind: 'video', durationInFrames: 0,
} as unknown as MediaAsset);
const { visible } = filterMediaAssets({
  assets: [asset('c', 'توت'), asset('a', 'أناناس'), asset('b', 'برتقال')],
  query: '',
  semanticResults: null,
  type: 'all',
  favoritesOnly: false,
  sort: 'name',
});
assert.deepEqual(visible.map((a) => a.id), ['a', 'b', 'c'], 'Arabic name sort order');

console.log('localeFormat.verify: dates/numbers/sort follow the UI language, no bare toLocale*() or raw aria-labels');
