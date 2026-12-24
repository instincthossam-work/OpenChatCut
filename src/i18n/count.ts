// Counted phrases in Arabic.
//
// A dictionary key such as "{n} 个片段" carries one Arabic value, and one value
// cannot be right for every count: Arabic has a dual and separate few/many
// forms, so "3 مقطع" and "11 مقطع" are both wrong. Components that print a count
// call tCount(key, count) instead of t(key, { n: count }); Arabic takes the form
// for the count's category, and every other locale keeps the dictionary string.
import { getLocale, t } from './locale';
import { pluralCategory, type PluralForms } from './plural';

/**
 * Arabic forms for the counted keys, keyed by the Chinese source key. A form may
 * contain "{n}"; when it does not, the number is put in front for the categories
 * that read with a number (few, many, other) and left out for zero, one and two,
 * whose Arabic wording already carries it.
 */
const AR_COUNTED: Record<string, PluralForms> = {
  '{n} 个片段': { zero: 'لا مقاطع', one: 'مقطع', two: 'مقطعان', few: 'مقاطع', many: 'مقطعًا', other: 'مقطع' },
  '已选择 {n} 个片段': {
    zero: 'لم يُحدَّد أي مقطع',
    one: 'حُدّد مقطع واحد',
    two: 'حُدّد مقطعان',
    few: 'حُدّد {n} مقاطع',
    many: 'حُدّد {n} مقطعًا',
    other: 'حُدّد {n} مقطع',
  },
  '{n} 个导出': { zero: 'لا تصديرات', one: 'تصدير', two: 'تصديران', few: 'تصديرات', many: 'تصديرًا', other: 'تصدير' },
  '{n} 分钟前': { one: 'قبل دقيقة', two: 'قبل دقيقتين', few: 'قبل {n} دقائق', many: 'قبل {n} دقيقة', other: 'قبل {n} دقيقة' },
  '{n} 小时前': { one: 'قبل ساعة', two: 'قبل ساعتين', few: 'قبل {n} ساعات', many: 'قبل {n} ساعة', other: 'قبل {n} ساعة' },
  '{n} 天前': { one: 'قبل يوم', two: 'قبل يومين', few: 'قبل {n} أيام', many: 'قبل {n} يومًا', other: 'قبل {n} يوم' },
  '（{n} 句）': { one: ' (سطر)', two: ' (سطران)', few: ' ({n} أسطر)', many: ' ({n} سطرًا)', other: ' ({n} سطر)' },
  '（{n} 车道）': { one: ' (مسار)', two: ' (مساران)', few: ' ({n} مسارات)', many: ' ({n} مسارًا)', other: ' ({n} مسار)' },
  '{n} 次': { one: 'مرة واحدة', two: 'مرتان', few: '{n} مرات', many: '{n} مرة', other: '{n} مرة' },
  '预览中 · {n} 个片段': {
    one: 'جارٍ المعاينة · مقطع',
    two: 'جارٍ المعاينة · مقطعان',
    few: 'جارٍ المعاينة · {n} مقاطع',
    many: 'جارٍ المعاينة · {n} مقطعًا',
    other: 'جارٍ المعاينة · {n} مقطع',
  },
  ' · {n} 个失败': { one: ' · فشل واحد', two: ' · فشلان', few: ' · {n} حالات فشل', many: ' · {n} فشلًا', other: ' · {n} فشل' },
  '将从素材池删除 {count} 个素材。': {
    one: 'سيُحذف أصل واحد من مكتبة الوسائط.',
    two: 'سيُحذف أصلان من مكتبة الوسائط.',
    few: 'سيُحذف {count} أصول من مكتبة الوسائط.',
    many: 'سيُحذف {count} أصلًا من مكتبة الوسائط.',
    other: 'سيُحذف {count} أصل من مكتبة الوسائط.',
  },
  '已接收并导入 {n} 个素材': {
    one: 'استُقبل وأُضيف أصل واحد',
    two: 'استُقبل وأُضيف أصلان',
    few: 'استُقبلت وأُضيفت {n} أصول',
    many: 'استُقبل وأُضيف {n} أصلًا',
    other: 'استُقبل وأُضيف {n} أصل',
  },
  '已删 {n} 个文件': { one: 'حُذف ملف واحد', two: 'حُذف ملفان', few: 'حُذفت {n} ملفات', many: 'حُذف {n} ملفًا', other: 'حُذف {n} ملف' },
  '使用所选的 {n} 张图片作为参考（编辑）': {
    one: 'استخدام الصورة المحددة كمرجع (تعديل)',
    two: 'استخدام الصورتين المحددتين كمرجع (تعديل)',
    few: 'استخدام {n} صور محددة كمرجع (تعديل)',
    many: 'استخدام {n} صورة محددة كمرجع (تعديل)',
    other: 'استخدام {n} صورة محددة كمرجع (تعديل)',
  },
};

/** Categories whose Arabic wording reads with the number in front of the noun. */
const PREFIXED = new Set<string>(['few', 'many', 'other']);

function fill(form: string, count: number, category: string): string {
  const filled = form.split('{n}').join(String(count)).split('{count}').join(String(count));
  if (filled !== form) return filled;
  return PREFIXED.has(category) ? `${count} ${form}` : form;
}

/** The counted phrase for `count` in `locale`. */
export function countPhrase(count: number, forms: PluralForms, locale = getLocale()): string {
  const category = pluralCategory(count, locale);
  const form = (forms as Record<string, string | undefined>)[category] ?? forms.other;
  return fill(form, count, category);
}

/** Keys that have Arabic counted forms. */
export function countedKeys(): string[] {
  return Object.keys(AR_COUNTED);
}

/**
 * A dictionary key with a count. Arabic uses its counted forms when the key has
 * them; every other locale, and any key without forms, falls back to the
 * dictionary string with {n} filled in.
 */
export function tCount(key: string, count: number): string {
  if (getLocale() === 'ar') {
    const forms = AR_COUNTED[key];
    if (forms) return countPhrase(count, forms, 'ar');
  }
  return t(key, { n: count, count });
}
