import assert from 'node:assert/strict';
import { formatUiDate, formatUiNumber } from './numberFormat';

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

console.log('numberFormat.verify: the interface keeps Latin digits');
