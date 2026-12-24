// The transcript reader shows spoken text next to a timecode and a position
// counter. All three are different kinds of text: the words follow their own
// language, the timecode is a value, and the file name is user text.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transcriptParagraphs, transcriptTimestamp } from './transcriptParagraphs';
import { isolateAuto, isolateLtr } from '../i18n/bidi';

const source = readFileSync(new URL('./TranscriptViewerDialog.tsx', import.meta.url), 'utf8');

assert.match(
  source,
  /className="cc-transcript-viewer-paragraph" style=\{\{ unicodeBidi: 'plaintext' \}\}/,
  'a spoken paragraph follows the language it is spoken in',
);
assert.match(
  source,
  /<span className="cc-transcript-viewer-time">\{isolateLtr\(transcriptTimestamp\(paragraph\.start\)\)\}<\/span>/,
  'the timecode keeps its digits and colon in written order',
);
assert.match(
  source,
  /isolateLtr\(index >= 0 \? `\$\{index \+ 1\} \/ \$\{entries\.length\}` : '1 \/ 1'\)/,
  'the position counter does not swap its two numbers in Arabic',
);
assert.match(source, /<strong title=\{asset\.name\} dir="auto">/, 'a file name in the header follows its own text');
assert.match(source, /aria-label=\{t\('文字稿：\{name\}', \{ name: isolateAuto\(asset\.name\) \}\)\}/, 'the region label isolates the name by its own direction');

// The two marks do different jobs and are not interchangeable.
assert.notEqual(isolateAuto('أحمد'), isolateLtr('أحمد'));
assert.equal(transcriptTimestamp(0), '0:00');
assert.equal(transcriptTimestamp(65_000), '1:05');
assert.equal(isolateLtr(transcriptTimestamp(65_000)), '\u20661:05\u2069');

// Arabic paragraphs still come out as spoken, one per pause.
const words = [
  { text: 'مرحبا', start: 0, end: 400 },
  { text: 'بكم', start: 400, end: 900 },
];
assert.equal(transcriptParagraphs(words).length, 1);

console.log('transcriptViewerBidi.verify: words, timecode, counter and file name each keep their direction');
