import assert from 'node:assert/strict';
import { AR } from './dict/ar';
import { countPhrase, countedKeys } from './count';

const clips = { zero: 'لا مقاطع', one: 'مقطع', two: 'مقطعان', few: 'مقاطع', many: 'مقطعًا', other: 'مقطع' };

// Every category, with the number only where Arabic reads it.
assert.equal(countPhrase(0, clips, 'ar'), 'لا مقاطع');
assert.equal(countPhrase(1, clips, 'ar'), 'مقطع');
assert.equal(countPhrase(2, clips, 'ar'), 'مقطعان');
assert.equal(countPhrase(3, clips, 'ar'), '3 مقاطع');
assert.equal(countPhrase(10, clips, 'ar'), '10 مقاطع');
assert.equal(countPhrase(11, clips, 'ar'), '11 مقطعًا');
assert.equal(countPhrase(99, clips, 'ar'), '99 مقطعًا');
assert.equal(countPhrase(100, clips, 'ar'), '100 مقطع');

// A form that carries its own wording is not prefixed again.
const selected = { zero: 'لم يُحدَّد أي مقطع', one: 'حُدّد مقطع واحد', two: 'حُدّد مقطعان', few: 'حُدّد {n} مقاطع', many: 'حُدّد {n} مقطعًا', other: 'حُدّد {n} مقطع' };
assert.equal(countPhrase(0, selected, 'ar'), 'لم يُحدَّد أي مقطع');
assert.equal(countPhrase(3, selected, 'ar'), 'حُدّد 3 مقاطع');
assert.equal(countPhrase(40, selected, 'ar'), 'حُدّد 40 مقطعًا');


// The {count} spelling of the placeholder is filled the same way.
const messages = { one: 'رسالة مصدر واحدة', two: 'رسالتا مصدر', few: '{count} رسائل مصدر', many: '{count} رسالة مصدر', other: '{count} رسالة مصدر' };
assert.equal(countPhrase(3, messages, 'ar'), '3 رسائل مصدر');
assert.equal(countPhrase(12, messages, 'ar'), '12 رسالة مصدر');

// The locale picks the category, not the wording: an English category table
// selects 'one' for 1 and 'other' for 3, and the form is filled the same way.
assert.equal(countPhrase(1, clips, 'en'), 'مقطع');
assert.equal(countPhrase(3, clips, 'en'), '3 مقطع');

// Every counted key must exist in the Arabic dictionary, or the forms are dead.
for (const key of countedKeys()) {
  assert.ok(key in AR, `Arabic dictionary is missing the counted key: ${key}`);
}

console.log(`count.verify: ${countedKeys().length} counted Arabic keys ok`);
