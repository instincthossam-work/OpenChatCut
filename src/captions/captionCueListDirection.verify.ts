// Reading direction inside the caption list. Two things there are not Arabic text
// and must not mirror with it: the cue timecode (digits and colons reorder in an
// RTL paragraph) and the cue text, whose direction has to come from the cue
// itself so a Latin line inside an Arabic project does not read backwards.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

assert.match(
  css,
  /\[dir="rtl"\] \.cc-timeline-timecode,\s*\n\[dir="rtl"\] \.cc-cap-cue-time \{ direction: ltr; \}/,
  'the caption cue timecode must stay left-to-right',
);
assert.match(
  css,
  /\[dir="rtl"\][^{]*\.cc-cap-cue-text[^{]*\{[^}]*unicode-bidi: plaintext/,
  'a cue line takes its direction from its own text',
);
// The manual editor's time columns hold a label, a number box and a unit; a fixed
// 64px column clipped them and an Arabic label is wider still.
assert.match(css, /\.cc-cap-manual-row \{ display:grid; grid-template-columns:max-content max-content/, 'time columns size to their content');

// A preset name is a flex child and needs min-width to ellipsize; without it a
// long Arabic name grew the row instead of clipping.
assert.match(css, /\.cc-caption-style-name \{ min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; \}/, 'preset names truncate instead of growing the row');

console.log('captionCueListDirection.verify: cue list reads correctly in Arabic');
