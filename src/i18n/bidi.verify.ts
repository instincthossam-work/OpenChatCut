import assert from 'node:assert/strict';
import { isolateAuto, isolateLtr, isolateRatios } from './bidi';

const LRI = '\u2066';
const FSI = '\u2068';
const PDI = '\u2069';

// A leading ratio is isolated, the Arabic after it is untouched.
assert.equal(isolateRatios('9:16 عمودي'), `${LRI}9:16${PDI} عمودي`);
// A ratio inside parentheses is isolated in place.
assert.equal(isolateRatios('ورق مسطّر (16:9)'), `ورق مسطّر (${LRI}16:9${PDI})`);
// No ratio, no change.
assert.equal(isolateRatios('بدون نسبة'), 'بدون نسبة');
assert.equal(isolateRatios(''), '');
// Idempotent: re-rendering the same label must not stack marks.
const once = isolateRatios('9:16 عمودي');
assert.equal(isolateRatios(once), once);
// Latin labels pass through with the same digits in the same order.
assert.equal(isolateRatios('16:9'), `${LRI}16:9${PDI}`);
// A file path is a single left-to-right run: isolated, its slashes keep their order.
assert.equal(isolateLtr('/Users/me/media/clip.mp4'), `${LRI}/Users/me/media/clip.mp4${PDI}`);
// Folder names can be Arabic and still live inside that path.
assert.ok(isolateLtr('مشروع/ملفات').startsWith(LRI));
// isolateLtr leaves an empty token empty rather than emitting a bare pair.
assert.equal(isolateLtr(''), '');

// Text whose direction is unknown gets a first-strong isolate, not an LTR one:
// an Arabic folder name must not be laid out as if it were Latin.
assert.equal(isolateAuto('مشروع/ملفات'), `${FSI}مشروع/ملفات${PDI}`);
assert.equal(isolateAuto('clips/2026'), `${FSI}clips/2026${PDI}`);
assert.equal(isolateAuto(''), '');
// The two isolations are different marks, so a caller cannot mix them by accident.
assert.notEqual(isolateAuto('16:9'), isolateLtr('16:9'));

console.log('bidi.verify: ok');
