// The top-bar language pill cycles ALL_LOCALES one click at a time, so the order
// decides what an Arabic user sees first. Arabic must sit next to English:
// switching out of Arabic should land on English, never on Chinese.
import assert from 'node:assert/strict';
import { ALL_LOCALES } from './locale';

const arabic = ALL_LOCALES.indexOf('ar');
const english = ALL_LOCALES.indexOf('en');
const chinese = ALL_LOCALES.indexOf('zh');

assert.notEqual(arabic, -1, 'Arabic must be a supported locale');
assert.equal(Math.abs(arabic - english), 1, 'Arabic and English must be adjacent in the cycle');
assert.notEqual((arabic + 1) % ALL_LOCALES.length, chinese, 'one click from Arabic must not land on Chinese');
assert.notEqual((arabic - 1 + ALL_LOCALES.length) % ALL_LOCALES.length, chinese, 'one click back from Arabic must not land on Chinese');

const previous = ALL_LOCALES[(arabic - 1 + ALL_LOCALES.length) % ALL_LOCALES.length];
const next = ALL_LOCALES[(arabic + 1) % ALL_LOCALES.length];
console.log(`localeOrder.verify: Arabic sits between ${previous} and ${next}`);
