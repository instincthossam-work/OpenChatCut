import assert from 'node:assert/strict';
import { formatUiDate, formatUiNumber } from './numberFormat';

const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/;

assert.equal(formatUiNumber(1234), '1,234');
assert.equal(formatUiNumber(1234.6, { maximumFractionDigits: 0 }), '1,235');
assert.doesNotMatch(formatUiNumber(1234567), ARABIC_INDIC, 'a count never renders Arabic-Indic digits');
assert.doesNotMatch(formatUiDate(Date.UTC(2026, 0, 7, 12, 0, 0)), ARABIC_INDIC, 'a date keeps Latin digits');

console.log('numberFormat.verify: the interface keeps Latin digits');
