// Counted phrases in Arabic.
//
// A dictionary key such as "{n} 个片段" carries one Arabic value, and one value
// cannot be right for every count: Arabic has a dual and separate few/many
// forms, so "3 مقطع" and "11 مقطع" are both wrong. Components that print a count
// call tCount(key, count) instead of t(key, { n: count }); Arabic takes the form
// for the count's category, and every other locale keeps the dictionary string.
import { getLocale, t } from './locale';
import { formFor, pluralCategory, type PluralForms } from './plural';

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

  '已跳过 {n} 个不支持的文件。': {
    one: 'تُخطّي ملف واحد غير مدعوم.',
    two: 'تُخطّي ملفان غير مدعومين.',
    few: 'تُخطّي {n} ملفات غير مدعومة.',
    many: 'تُخطّي {n} ملفًا غير مدعوم.',
    other: 'تُخطّي {n} ملف غير مدعوم.',
  },
  '有 {n} 个素材无法解码，已跳过': {
    one: 'تعذّر فك ترميز أصل واحد وتُخطّي.',
    two: 'تعذّر فك ترميز أصلين وتُخطّيا.',
    few: 'تعذّر فك ترميز {n} أصول وتُخطّيت.',
    many: 'تعذّر فك ترميز {n} أصلًا وتُخطّي.',
    other: 'تعذّر فك ترميز {n} أصل وتُخطّي.',
  },
  '已从文件夹按文件名重链 {n} 个素材': {
    one: 'أُعيد ربط أصل واحد من المجلد بالاسم.',
    two: 'أُعيد ربط أصلين من المجلد بالاسم.',
    few: 'أُعيد ربط {n} أصول من المجلد بالاسم.',
    many: 'أُعيد ربط {n} أصلًا من المجلد بالاسم.',
    other: 'أُعيد ربط {n} أصل من المجلد بالاسم.',
  },
  '语义结果 {n} 个': {
    one: 'نتيجة دلالية واحدة',
    two: 'نتيجتان دلاليتان',
    few: '{n} نتائج دلالية',
    many: '{n} نتيجة دلالية',
    other: '{n} نتيجة دلالية',
  },
  '已用 {n} 次': {
    one: 'استُخدم مرة واحدة',
    two: 'استُخدم مرتين',
    few: 'استُخدم {n} مرات',
    many: 'استُخدم {n} مرة',
    other: 'استُخدم {n} مرة',
  },
  '{n} 个透明 MOV 文件': {
    one: 'ملف MOV شفاف واحد',
    two: 'ملفا MOV شفافان',
    few: '{n} ملفات MOV شفافة',
    many: '{n} ملف MOV شفافًا',
    other: '{n} ملف MOV شفاف',
  },
  '{n} 个有效跟踪点': {
    one: 'نقطة تتبع صالحة واحدة',
    two: 'نقطتا تتبع صالحتان',
    few: '{n} نقاط تتبع صالحة',
    many: '{n} نقطة تتبع صالحة',
    other: '{n} نقطة تتبع صالحة',
  },
  '已选 {n} 个场景': {
    one: 'حُدّد مشهد واحد',
    two: 'حُدّد مشهدان',
    few: 'حُدّدت {n} مشاهد',
    many: 'حُدّد {n} مشهدًا',
    other: 'حُدّد {n} مشهد',
  },
  '已顺手清掉 {n} 份孤儿工程文档(测试残留)': {
    one: 'نُظّف مستند مشروع يتيم واحد (بقايا اختبار)',
    two: 'نُظّف مستندَا مشروع يتيمان (بقايا اختبار)',
    few: 'نُظّفت {n} مستندات مشاريع يتيمة (بقايا اختبار)',
    many: 'نُظّف {n} مستند مشروع يتيم (بقايا اختبار)',
    other: 'نُظّف {n} مستند مشروع يتيم (بقايا اختبار)',
  },
  '{n} 个动态图层': {
    one: 'طبقة متحركة واحدة',
    two: 'طبقتان متحركتان',
    few: '{n} طبقات متحركة',
    many: '{n} طبقة متحركة',
    other: '{n} طبقة متحركة',
  },

  '删除（{n}）': {
    one: 'حذف المقطع',
    two: 'حذف المقطعين',
    few: 'حذف {n} مقاطع',
    many: 'حذف {n} مقطعًا',
    other: 'حذف {n} مقطع',
  },
  '波纹删除（{n}）': {
    one: 'حذف مموّج لمقطع واحد',
    two: 'حذف مموّج لمقطعين',
    few: 'حذف مموّج لـ {n} مقاطع',
    many: 'حذف مموّج لـ {n} مقطعًا',
    other: 'حذف مموّج لـ {n} مقطع',
  },
  '添加到 AI 对话框（{n}）': {
    one: 'إضافة أصل واحد إلى محادثة الذكاء الاصطناعي',
    two: 'إضافة أصلين إلى محادثة الذكاء الاصطناعي',
    few: 'إضافة {n} أصول إلى محادثة الذكاء الاصطناعي',
    many: 'إضافة {n} أصلًا إلى محادثة الذكاء الاصطناعي',
    other: 'إضافة {n} أصل إلى محادثة الذكاء الاصطناعي',
  },
  '已应用效果（{n}）': {
    one: 'طُبّق تأثير واحد',
    two: 'طُبّق تأثيران',
    few: 'طُبّقت {n} تأثيرات',
    many: 'طُبّق {n} تأثيرًا',
    other: 'طُبّق {n} تأثير',
  },
  '特效×{n}': {
    one: 'مؤثر واحد',
    two: 'مؤثران',
    few: '{n} مؤثرات',
    many: '{n} مؤثرًا',
    other: '{n} مؤثر',
  },
  ' · {n} 词': {
    one: ' · كلمة واحدة',
    two: ' · كلمتان',
    few: ' · {n} كلمات',
    many: ' · {n} كلمة',
    other: ' · {n} كلمة',
  },
  '包含疑似背景音乐（已跳过 {n} 段）': {
    one: 'يتضمن موسيقى خلفية محتملة (تُخطّيت فقرة واحدة)',
    two: 'يتضمن موسيقى خلفية محتملة (تُخطّيت فقرتان)',
    few: 'يتضمن موسيقى خلفية محتملة (تُخطّيت {n} فقرات)',
    many: 'يتضمن موسيقى خلفية محتملة (تُخطّي {n} فقرة)',
    other: 'يتضمن موسيقى خلفية محتملة (تُخطّي {n} فقرة)',
  },
  '文件夹导入不完整：仅检查前 {n} 个文件。': {
    one: 'استيراد المجلد غير مكتمل: فُحص ملف واحد فقط.',
    two: 'استيراد المجلد غير مكتمل: فُحص ملفان فقط.',
    few: 'استيراد المجلد غير مكتمل: فُحصت أول {n} ملفات فقط.',
    many: 'استيراد المجلد غير مكتمل: فُحص أول {n} ملفًا فقط.',
    other: 'استيراد المجلد غير مكتمل: فُحص أول {n} ملف فقط.',
  },
  '有 {n} 个素材丢失或无法加载。选择文件夹搜索，或从行内重新链接。': {
    one: 'أصل واحد مفقود أو تعذّر تحميله. اختر مجلدًا للبحث، أو أعد الربط من الصف.',
    two: 'أصلان مفقودان أو تعذّر تحميلهما. اختر مجلدًا للبحث، أو أعد الربط من الصف.',
    few: '{n} أصول مفقودة أو تعذّر تحميلها. اختر مجلدًا للبحث، أو أعد الربط من الصف.',
    many: '{n} أصلًا مفقودًا أو تعذّر تحميله. اختر مجلدًا للبحث، أو أعد الربط من الصف.',
    other: '{n} أصل مفقود أو تعذّر تحميله. اختر مجلدًا للبحث، أو أعد الربط من الصف.',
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
  return fill(formFor(forms, category), count, category);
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
