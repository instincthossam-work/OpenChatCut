// The language menu has to be usable by someone who cannot read the current
// interface language: every option appears in its own script, and every
// supported locale appears. The pill used to cycle to the next locale on click,
// which put an Arabic reader on Chinese.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ALL_LOCALES } from './locale';
import { LANGUAGE_MARKS, NATIVE_LANGUAGE_NAMES } from './nativeLanguageNames';

const SCRIPT: Readonly<Record<string, RegExp>> = {
  ar: /^[\u0600-\u06FF\s]+$/,
  zh: /^[\u4e00-\u9fff]+$/,
  ru: /^[\u0400-\u04FF\s]+$/,
  en: /^[A-Za-z\s]+$/,
  it: /^[A-Za-z\s]+$/,
};

for (const locale of ALL_LOCALES) {
  const name = NATIVE_LANGUAGE_NAMES[locale];
  assert.ok(name && name.trim(), `${locale} has a native name`);
  assert.match(name, SCRIPT[locale]!, `${locale} is written in its own script`);
  assert.ok(LANGUAGE_MARKS[locale], `${locale} has a pill mark`);
}

const names = ALL_LOCALES.map((locale) => NATIVE_LANGUAGE_NAMES[locale]);
assert.equal(new Set(names).size, names.length, 'no two languages share a name');

const topBar = readFileSync(new URL('../components/TopBar.tsx', import.meta.url), 'utf8');
assert.ok(!/ALL_LOCALES\.indexOf\(locale\) \+ 1/.test(topBar), 'the pill no longer cycles through locales');
assert.ok(/NATIVE_LANGUAGE_NAMES\.map|ALL_LOCALES\.map/.test(topBar), 'the menu lists every locale');
assert.ok(/aria-haspopup="menu"/.test(topBar), 'the pill announces the menu');

console.log(`nativeLanguageNames.verify: ${ALL_LOCALES.length} languages, each in its own script, no cycling`);
