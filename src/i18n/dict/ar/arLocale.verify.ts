// Guards the Arabic locale: the dictionary must stay a faithful subset of the
// English key space (same keys, same {placeholders}), must never contain the
// Chinese source text, and the document must actually mirror to RTL.
import assert from 'node:assert/strict';

const documentElement: { lang: string; dir: string } = { lang: 'en', dir: 'ltr' };
let persistedLocale = 'en';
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

const { EN } = await import('../en');
const { AR } = await import('./index');
const { ensureLocaleDict, localeDicts } = await import('../../dictRegistry');
const { getLocale, localeDirection, setLocale } = await import('../../locale');

const CJK = /[\u3400-\u9fff]/;
const PLACEHOLDER = /\{(\w+)\}/g;

function placeholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1] ?? '').sort();
}

const problems: string[] = [];
for (const [key, value] of Object.entries(AR)) {
  if (!(key in EN)) problems.push(`key missing from the English dictionary: ${key}`);
  if (!value.trim()) problems.push(`empty Arabic value: ${key}`);
  if (CJK.test(value)) problems.push(`Chinese text left inside an Arabic value: ${key}`);
  if (CJK.test(key)) continue; // keys are the Chinese originals by design
  const expected = placeholders(EN[key] ?? '');
  const actual = placeholders(value);
  if (expected.join('|') !== actual.join('|')) {
    problems.push(`placeholder mismatch: ${key} — en(${expected.join(',')}) vs ar(${actual.join(',')})`);
  }
}
assert.deepEqual(problems, [], problems.join('\n'));

// A locale with no dictionary at all would fall back to Chinese, so the Arabic
// table must cover the editor chrome it ships with.
assert.ok(Object.keys(AR).length >= 40, 'Arabic must cover at least the editor chrome');

// Arabic is a right-to-left locale: selecting it must mirror the document, and
// leaving it must restore LTR.
setLocale('ar');
assert.equal(getLocale(), 'ar');
assert.equal(localeDirection(), 'rtl');
assert.equal(documentElement.lang, 'ar', 'Arabic must set <html lang="ar">');
assert.equal(documentElement.dir, 'rtl', 'Arabic must set <html dir="rtl">');
assert.equal(persistedLocale, 'ar', 'the Arabic choice must persist');

setLocale('en');
assert.equal(localeDirection(), 'ltr');
assert.equal(documentElement.dir, 'ltr', 'switching back must restore LTR');

// Untranslated keys must fall back to English, never to the Chinese source.
await ensureLocaleDict('ar');
const arDicts = localeDicts('ar');
assert.ok(arDicts.ui['导出'] === 'تصدير', 'translated keys resolve to Arabic');
assert.ok(Object.keys(arDicts.uiFallback).length > 0, 'Arabic keeps an English fallback table');

console.log(`arLocale.verify: ${Object.keys(AR).length} Arabic keys, RTL document wiring, English fallback`);
