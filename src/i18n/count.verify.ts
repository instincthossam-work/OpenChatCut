import assert from 'node:assert/strict';
import { AR } from './dict/ar';
import { countPhrase, countedKeys, tCount } from './count';
import { setLocale } from './locale';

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

// The second batch: media, export and studio counts that used to print one
// dictionary form for every number. tCount is what the components call.
setLocale('ar');
const batch: Array<[string, Record<number, string>]> = [
  ['已跳过 {n} 个不支持的文件。', { 1: 'تُخطّي ملف واحد غير مدعوم.', 2: 'تُخطّي ملفان غير مدعومين.', 3: 'تُخطّي 3 ملفات غير مدعومة.', 11: 'تُخطّي 11 ملفًا غير مدعوم.' }],
  ['有 {n} 个素材无法解码，已跳过', { 1: 'تعذّر فك ترميز أصل واحد وتُخطّي.', 2: 'تعذّر فك ترميز أصلين وتُخطّيا.', 3: 'تعذّر فك ترميز 3 أصول وتُخطّيت.' }],
  ['已从文件夹按文件名重链 {n} 个素材', { 1: 'أُعيد ربط أصل واحد من المجلد بالاسم.', 2: 'أُعيد ربط أصلين من المجلد بالاسم.', 3: 'أُعيد ربط 3 أصول من المجلد بالاسم.' }],
  ['语义结果 {n} 个', { 1: 'نتيجة دلالية واحدة', 2: 'نتيجتان دلاليتان', 3: '3 نتائج دلالية', 11: '11 نتيجة دلالية' }],
  ['已用 {n} 次', { 1: 'استُخدم مرة واحدة', 2: 'استُخدم مرتين', 3: 'استُخدم 3 مرات' }],
  ['{n} 个透明 MOV 文件', { 1: 'ملف MOV شفاف واحد', 2: 'ملفا MOV شفافان', 3: '3 ملفات MOV شفافة' }],
  ['{n} 个有效跟踪点', { 1: 'نقطة تتبع صالحة واحدة', 2: 'نقطتا تتبع صالحتان', 3: '3 نقاط تتبع صالحة' }],
  ['已选 {n} 个场景', { 1: 'حُدّد مشهد واحد', 2: 'حُدّد مشهدان', 3: 'حُدّدت 3 مشاهد' }],
  ['已顺手清掉 {n} 份孤儿工程文档(测试残留)', { 1: 'نُظّف مستند مشروع يتيم واحد (بقايا اختبار)', 2: 'نُظّف مستندَا مشروع يتيمان (بقايا اختبار)', 3: 'نُظّفت 3 مستندات مشاريع يتيمة (بقايا اختبار)' }],
  ['{n} 个动态图层', { 1: 'طبقة متحركة واحدة', 2: 'طبقتان متحركتان', 3: '3 طبقات متحركة' }],
];
for (const [key, expected] of batch) {
  for (const [count, phrase] of Object.entries(expected)) {
    assert.equal(tCount(key, Number(count)), phrase, `${key} at ${count}`);
  }
}
console.log(`count.verify: ${countedKeys().length} counted Arabic keys ok (${batch.length} added this pass)`);
