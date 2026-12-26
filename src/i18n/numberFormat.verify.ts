import assert from 'node:assert/strict';
import { formatUiDate, formatUiNumber, uiLocale } from './numberFormat';

const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/;

assert.equal(formatUiNumber(1234), '1,234');
assert.equal(formatUiNumber(1234.6, { maximumFractionDigits: 0 }), '1,235');
assert.doesNotMatch(formatUiNumber(1234567), ARABIC_INDIC, 'a count never renders Arabic-Indic digits');
assert.doesNotMatch(formatUiDate(Date.UTC(2026, 0, 7, 12, 0, 0)), ARABIC_INDIC, 'a date keeps Latin digits');


// A multiplier is a number plus a symbol: "1.25×" paints as "×1.25" in RTL unless
// the run is isolated, which the inspector and the proposal card do.
import { isolateLtr } from './bidi';
assert.equal(isolateLtr('1.25×'), '\u20661.25×\u2069');
assert.equal(isolateLtr('×7'), '\u2066×7\u2069');

// The date follows the interface language, not the OS one, and still keeps
// Latin digits: an Arabic reader gets Arabic month names with 1/7/2026.
assert.equal(uiLocale('ar'), 'ar');
assert.equal(uiLocale('zh'), 'zh-CN');
assert.equal(uiLocale('it'), 'it');
const july = Date.UTC(2026, 6, 7, 12, 0, 0);
const longDate = { year: 'numeric', month: 'long', day: 'numeric' } as const;
assert.match(formatUiDate(july, longDate, 'ar'), /[\u0600-\u06ff]/, 'an Arabic interface names the month in Arabic');
assert.doesNotMatch(formatUiDate(july, longDate, 'ar'), ARABIC_INDIC, 'and still with Latin digits');
assert.match(formatUiDate(july, longDate, 'en'), /July/, 'an English interface names it in English');
assert.equal(formatUiDate(july, { dateStyle: 'short' }, 'en'), '7/7/26');

// The call sites that used to format a date themselves.
import { readFileSync } from 'node:fs';
const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');
const actions = read('../shortcuts/useEditorActions.ts');
assert.match(actions, /t\('版本 \{time\}', \{/, 'a saved version is named in the interface language');
assert.match(actions, /time: formatUiDate\(Date\.now\(\)/, 'and its date comes from the shared formatter');
assert.doesNotMatch(actions, /toLocaleString\('zh-CN'/, 'no version name is pinned to one language');
const installed = read('../library/ExtensionInstalled.tsx');
assert.match(installed, /isolateLtr\(formatUiDate\(pack\.installedAt/, 'an install date keeps its digits in order and follows the language');
const captionStyles = read('../captions/CaptionStyleMenu.tsx');
assert.match(captionStyles, /t\('我的样式'\)/, 'a new caption style is named in the interface language');
assert.match(captionStyles, /formatUiDate\(Date\.now\(\)/, 'with a date from the shared formatter');

console.log('numberFormat.verify: the interface keeps Latin digits and formats dates in its own language');
