// One source string, one Arabic sentence. The dictionary is split by panel, so
// the same key can be written twice; when the two values drift apart the same
// label reads differently depending on which panel drew it, and nobody notices
// because no screen shows both.
//
// Some keys are allowed to differ, because one Chinese key covers two senses
// that Arabic has to separate: copy and duplicate, singular and plural, the
// action and its result. Each one is listed here with the reason, so the next
// contributor either fixes a real drift or adds a line explaining why the two
// values must stay apart.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('./', import.meta.url);
const ENTRY = /^\s*'((?:[^'\\]|\\.)+)':\s*'((?:[^'\\]|\\.)*)',?\s*$/;

/** Keys whose two values are deliberate: one source string, two senses. */
const INTENTIONAL = new Map<string, string>([
  ['速度', 'tempo in the audio panel, generic speed in chat'],
  ['字', 'the sample glyph on a caption style swatch'],
  ['字幕样式', 'one style as a field label, the styles as a section title'],
  ['复制', 'copy in one panel, duplicate in another'],
  ['图片输入', 'media input in chat, image input in settings'],
  ['技能', 'a single skill and the skills section'],
  ['格式', 'file format and formatting'],
  ['编码', 'with and without the (Codec) gloss'],
  ['硬切', 'a hard cut and a plain cut'],
  ['转写', 'the act of transcribing and the transcript it produces'],
  ['预览', 'indefinite and definite'],
  ['图片', 'indefinite and definite'],
  ['冲击', 'punch and impulse effect names'],
  ['心跳脉冲', 'pulse and beat'],
  ['音频', 'indefinite and definite'],
  ['生成图片', 'one image and images'],
  ['9:16 竖屏（短视频）', 'the product-name label and the Arabic label for the same ratio'],
  ['取消生成', 'cancel the generation and a plain cancel'],
  ['取消收藏', 'two phrasings for removing a favourite'],
  ['已安装', 'installed as a noun and as an adjective'],
]);

const values = new Map<string, Map<string, string[]>>();
for (const name of readdirSync(dir)) {
  if (!name.endsWith('.ts') || /\.verify\.ts$/.test(name) || name === 'index.ts') continue;
  readFileSync(new URL(name, dir), 'utf8').split('\n').forEach((line, index) => {
    const match = ENTRY.exec(line);
    if (!match) return;
    const key = match[1] ?? '';
    const value = match[2] ?? '';
    if (!values.has(key)) values.set(key, new Map());
    const seen = values.get(key)!;
    if (!seen.has(value)) seen.set(value, []);
    seen.get(value)!.push(`${name}:${index + 1}`);
  });
}

const conflicts = [...values.entries()]
  .filter(([, seen]) => seen.size > 1)
  .filter(([key]) => !INTENTIONAL.has(key))
  .map(([key, seen]) => `${key} -> ${[...seen.entries()].map(([value, where]) => `${JSON.stringify(value)} (${where.join(', ')})`).join(' | ')}`);

assert.deepEqual(conflicts, [], `One Arabic value per key, or a line in INTENTIONAL explaining why not:\n${conflicts.join('\n')}`);
console.log(`conflicts.verify: ${values.size} Arabic keys, ${INTENTIONAL.size} deliberate splits, no silent drift`);
