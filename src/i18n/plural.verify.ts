// Arabic needs six count forms; English needs two. This checks the category the
// runtime picks for each count, that a missing form falls back instead of
// blanking the line, and that every key with forms still exists in the
// dictionaries so the non-numeric path keeps working.
import assert from 'node:assert/strict';
import { pickPluralForm, pluralCategory, pluralFormsFor, pluralKeys, type PluralForms } from './plural';
import { AR } from './dict/ar/index';
import { EN } from './dict/en/index';

// Arabic: 0 zero · 1 one · 2 two · 3-10 few · 11-99 many · 100+ other.
const arabic = [0, 1, 2, 3, 10, 11, 99, 100, 102, 1000];
assert.deepEqual(
  arabic.map((n) => pluralCategory('ar', n)),
  ['zero', 'one', 'two', 'few', 'few', 'many', 'many', 'other', 'other', 'other'],
);

// English and Italian only have one/other.
assert.equal(pluralCategory('en', 1), 'one');
assert.equal(pluralCategory('en', 0), 'other');
assert.equal(pluralCategory('en', 2), 'other');
assert.equal(pluralCategory('it', 1), 'one');

// A missing form falls back to `other` rather than rendering nothing.
const sparse: PluralForms = { other: 'other-form' };
assert.equal(pickPluralForm(sparse, 'ar', 2), 'other-form');
assert.equal(pickPluralForm(sparse, 'ar', 1), 'other-form');

// The scene count really changes wording across the categories.
const scenes = pluralFormsFor('已选 {n} 个场景', 'ar');
assert.ok(scenes, 'the scene count has Arabic forms');
assert.equal(pickPluralForm(scenes, 'ar', 1), 'مشهد واحد مختار');
assert.equal(pickPluralForm(scenes, 'ar', 2), 'مشهدان مختاران');
assert.equal(pickPluralForm(scenes, 'ar', 5), '{n} مشاهد مختارة');
assert.equal(pickPluralForm(scenes, 'ar', 25), '{n} مشهدًا مختارًا');
assert.equal(pickPluralForm(scenes, 'ar', 100), '{n} مشهد مختار');
const scenesEn = pluralFormsFor('已选 {n} 个场景', 'en');
assert.ok(scenesEn, 'the scene count has English forms too');
assert.equal(pickPluralForm(scenesEn, 'en', 1), '1 scene selected');
assert.equal(pickPluralForm(scenesEn, 'en', 4), '{n} scenes selected');

// The newer batches really change wording too, not only the scene count.
const synced = pluralFormsFor('已同步 {n} 个片段', 'ar')!;
assert.equal(pickPluralForm(synced, 'ar', 0), 'لم يُزامَن أي مقطع');
assert.equal(pickPluralForm(synced, 'ar', 2), 'زُومن مقطعان');
assert.equal(pickPluralForm(synced, 'ar', 7), 'زُومنت {n} مقاطع');
assert.equal(pickPluralForm(synced, 'ar', 40), 'زُومن {n} مقطعًا');
const items = pluralFormsFor('{n} 个项目', 'ar')!;
assert.equal(pickPluralForm(items, 'ar', 1), 'عنصر واحد');
assert.equal(pickPluralForm(items, 'ar', 3), '{n} عناصر');
assert.equal(pickPluralForm(items, 'ar', 1000), '{n} عنصر');
assert.equal(pickPluralForm(items, 'ar', 250), '{n} عنصرًا', '250 falls in many, not other');
const seconds = pluralFormsFor('{n} 秒', 'ar')!;
assert.equal(pickPluralForm(seconds, 'ar', 2), 'ثانيتان');
assert.equal(pickPluralForm(seconds, 'ar', 5), '{n} ثوانٍ');

const missing = pluralFormsFor('有 {n} 个素材丢失或无法加载。选择文件夹搜索，或从行内重新链接。', 'ar')!;
assert.equal(pickPluralForm(missing, 'ar', 0), 'لا مواد مفقودة أو فاشلة التحميل.');
assert.equal(pickPluralForm(missing, 'ar', 1), 'مادة واحدة مفقودة أو فشل تحميلها. اختر مجلدًا للبحث، أو أعد الربط من كل صف.');
assert.equal(pickPluralForm(missing, 'ar', 4), '{n} مواد مفقودة أو فشل تحميلها. اختر مجلدًا للبحث، أو أعد الربط من كل صف.');
const threads = pluralFormsFor('{n} 线程', 'ar')!;
assert.equal(pickPluralForm(threads, 'ar', 2), 'خيطان');
assert.equal(pickPluralForm(threads, 'ar', 12), '{n} خيطًا');

// A string that is not counted, or a locale with no forms, is not intercepted.
assert.equal(pluralFormsFor('生成', 'ar'), undefined);
assert.equal(pluralFormsFor('已选 {n} 个场景', 'zh'), undefined);

// Every key with forms must still be a real dictionary entry in Arabic and
// English, and every form must carry the {n} placeholder the count fills in.
for (const key of pluralKeys()) {
  assert.ok(AR[key] !== undefined, `plural key missing from the Arabic dictionary: ${key}`);
  assert.ok(EN[key] !== undefined, `plural key missing from the English dictionary: ${key}`);
  for (const locale of ['ar', 'en'] as const) {
    const forms = pluralFormsFor(key, locale)!;
    for (const [category, text] of Object.entries(forms)) {
      assert.ok(text.trim().length > 0, `${key} [${locale}/${category}] is empty`);
      if (text.includes('{n}') === false && /zero|one|two/.test(category) === false) {
        assert.fail(`${key} [${locale}/${category}] drops the {n} placeholder`);
      }
    }
  }
}

console.log(`plural.verify: 6 Arabic categories, ${pluralKeys().length} counted keys, fallback and placeholders intact`);

// End to end: t() must pick the category from the active locale and still fill
// {n}. The DOM/localStorage shim is the same one locale.verify uses.
const documentElement = { lang: 'en', dir: 'ltr' };
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: () => 'en', setItem: () => {} },
});
Object.defineProperty(globalThis, 'document', { configurable: true, value: { documentElement } });
const { t, setLocale, ensureLocaleDict } = await import('./locale');
setLocale('ar');
// Before the dictionary is in memory every lookup falls back to the Chinese
// original, and a counted string must do the same instead of jumping to the
// plural table's language on its own.
assert.equal(t('已选 {n} 个场景', { n: 2 }), '已选 2 个场景', 'Chinese key until the dictionary loads, no plural form');
await ensureLocaleDict('ar');
assert.equal(t('已选 {n} 个场景', { n: 1 }), 'مشهد واحد مختار');
assert.equal(t('已选 {n} 个场景', { n: 2 }), 'مشهدان مختاران');
assert.equal(t('已选 {n} 个场景', { n: 5 }), '5 مشاهد مختارة');
assert.equal(t('已选 {n} 个场景', { n: 25 }), '25 مشهدًا مختارًا');
assert.equal(t('已选 {n} 个场景', { n: 100 }), '100 مشهد مختار');
assert.equal(t('总长约 {n} 秒', { n: 3 }), 'الطول الكلي نحو 3 ثوانٍ');
await ensureLocaleDict('en');
setLocale('en');
assert.equal(t('已选 {n} 个场景', { n: 1 }), '1 scene selected');
assert.equal(t('已选 {n} 个场景', { n: 4 }), '4 scenes selected');
// Without a numeric n the plain dictionary value is used, unchanged.
assert.equal(t('已选 {n} 个场景'), '{n} scenes selected');

console.log('plural.verify: t() picks the Arabic category and fills {n} end to end');
