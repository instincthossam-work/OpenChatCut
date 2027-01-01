// The export history prints one label per record. Two ways that goes wrong
// without a failing check: a format the store can hold has no key (the raw
// enum paints "SUBTITLES" inside the Arabic UI), or it has a key that only
// exists in one language (the other language silently shows the Chinese
// original). Both are asserted here, over the real dictionaries.
import assert from 'node:assert/strict';
import { EXPORT_FORMATS, EXPORT_FORMAT_KEYS, exportFormatLabel } from './exportHistoryFormat';
import { AR } from '../i18n/dict/ar';
import { EN } from '../i18n/dict/en';

const CJK = /[\u4e00-\u9fff]/;

// Every documented format is mapped, and nothing else is claimed.
assert.deepEqual([...EXPORT_FORMATS].sort(), [...Object.keys(EXPORT_FORMAT_KEYS)].sort());

for (const format of EXPORT_FORMATS) {
  const key = EXPORT_FORMAT_KEYS[format]!;
  const arabic = AR[key];
  const english = EN[key];
  assert.ok(arabic && arabic.trim().length > 0, `no Arabic label for export format ${format} (key ${key})`);
  assert.ok(english && english.trim().length > 0, `no English label for export format ${format} (key ${key})`);
  // A label that still contains its own Chinese original was never translated.
  assert.ok(!CJK.test(arabic!), `Arabic label for ${format} still contains Chinese: ${arabic}`);
  assert.ok(!CJK.test(english!), `English label for ${format} still contains Chinese: ${english}`);
}

// The resolved label is what the dialog prints, not the key.
const t = (key: string) => AR[key] ?? key;
assert.equal(exportFormatLabel('subtitles', t), AR['字幕']);
assert.equal(exportFormatLabel('video', t), AR['视频']);
assert.equal(exportFormatLabel('xml', t), 'XML');
// An unknown format keeps its enum, uppercased, instead of printing nothing.
assert.equal(exportFormatLabel('gif', t), 'GIF');

console.log(`exportHistoryFormat.verify: ${EXPORT_FORMATS.length} formats labelled in both languages, no raw enum`);
