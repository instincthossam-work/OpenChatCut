// The timeline is pinned left-to-right so time always flows the same way. Its
// chrome must stay that way — but the *text* on a clip is a name, not a time: an
// Arabic clip name inside the LTR island reads backwards and loses its first
// letters to the ellipsis. Plaintext gives each label the direction of its own
// first strong character while the ruler and the playhead stay LTR.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');

assert.match(
  css,
  /\[dir="rtl"\] \.cc-timeline,\s*\n\[dir="rtl"\] \.cc-timeline-ruler,\s*\n\[dir="rtl"\] \.cc-timeline-timecode,\s*\n\[dir="rtl"\] \.cc-cap-cue-time \{ direction: ltr; \}/,
  'the timeline and its timecodes stay left-to-right',
);
assert.match(
  css,
  /\[dir="rtl"\] \.cc-clip-label,[\s\S]*?\{ unicode-bidi: plaintext; \}/,
  'a clip label reads by its own text',
);

console.log('timelineLabelDirection.verify: timeline chrome LTR, clip names by content');
