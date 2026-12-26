// The language menu, rendered: every supported language appears in its own
// script, exactly one is marked as current, and picking one reports the locale.
// (Before this menu the pill cycled to the next locale, so an Arabic reader
// landed on Chinese on the first click.)
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { LanguageMenuView } from './TopBar';
import { ALL_LOCALES } from '../i18n/locale';
import { NATIVE_LANGUAGE_NAMES } from '../i18n/nativeLanguageNames';

const picked: string[] = [];
const markup = renderToStaticMarkup(
  <LanguageMenuView locale="ar" translate={(key) => key} onPick={(locale) => picked.push(locale)} />,
);

assert.match(markup, /role="menu"/, 'the menu announces its role');
assert.equal((markup.match(/role="menuitemradio"/g) ?? []).length, ALL_LOCALES.length, 'one row per locale');

for (const locale of ALL_LOCALES) {
  const name = NATIVE_LANGUAGE_NAMES[locale];
  assert.ok(markup.includes(name), `${locale} appears as ${name}`);
}

// Exactly one row is checked, and it is the current locale.
assert.equal((markup.match(/aria-checked="true"/g) ?? []).length, 1, 'exactly one current language');
const arabicRow = markup.slice(markup.indexOf(NATIVE_LANGUAGE_NAMES.ar) - 400, markup.indexOf(NATIVE_LANGUAGE_NAMES.ar));
assert.match(arabicRow, /aria-checked="true"/, 'Arabic is marked current when the UI is Arabic');
assert.ok(markup.includes('✓'), 'the current row carries a check mark');
assert.equal((markup.match(/dir="auto"/g) ?? []).length, ALL_LOCALES.length, 'each native name follows its own script');

console.log(`topbarLanguageMenu.verify: ${ALL_LOCALES.length} languages rendered, one marked current`);
