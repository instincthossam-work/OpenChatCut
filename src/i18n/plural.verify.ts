// Arabic plural categories: zero, one, two (dual), few (3-10), many (11-99),
// other (100+). The helper must pick the same category Intl does, and locales
// with fewer categories must fall back to `other` instead of returning nothing.
import assert from 'node:assert/strict';
import { countOf, plural } from './plural';

const clip = { zero: 'لا مقاطع', one: 'مقطع', two: 'مقطعان', few: 'مقاطع', many: 'مقطعًا', other: 'مقطع' };

assert.equal(plural(0, clip, 'ar'), 'لا مقاطع');
assert.equal(plural(1, clip, 'ar'), 'مقطع');
assert.equal(plural(2, clip, 'ar'), 'مقطعان');
assert.equal(plural(3, clip, 'ar'), 'مقاطع');
assert.equal(plural(10, clip, 'ar'), 'مقاطع');
assert.equal(plural(11, clip, 'ar'), 'مقطعًا');
assert.equal(plural(99, clip, 'ar'), 'مقطعًا');
assert.equal(plural(100, clip, 'ar'), 'مقطع');
assert.equal(countOf(3, clip, 'ar'), '3 مقاطع');

const english = { one: 'clip', other: 'clips' };
assert.equal(plural(1, english, 'en'), 'clip');
assert.equal(plural(0, english, 'en'), 'clips');
assert.equal(plural(7, english, 'en'), 'clips');
// A locale with no dedicated form for a category uses `other`.
assert.equal(plural(2, english, 'en'), 'clips');

console.log('plural.verify: Arabic plural categories and the other-locale fallback');
