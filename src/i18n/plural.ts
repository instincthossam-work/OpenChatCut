// Arabic counts in six categories, not two. «{n} مشهد مختار» is right for 11 and
// 100 but wrong for 1, 2, 3 and 11-99, where Arabic uses a different noun form
// (مشهد / مشهدان / مشاهد / مشهدًا). English needs two forms, Italian and Russian
// their own — Intl.PluralRules already knows the rules, so this layer only has
// to carry the wording and pick by category.
//
// A counted string opts in by adding an entry here, keyed by the same Chinese
// original the dictionary uses. Locales without an entry keep the plain
// dictionary value, so nothing breaks while a translation is missing.
import type { Locale } from './locale';

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/** The categories a locale actually uses; `other` is required, the rest optional. */
export type PluralForms = Partial<Record<PluralCategory, string>> & { other: string };

const rules = new Map<Locale, Intl.PluralRules>();

function rulesFor(locale: Locale): Intl.PluralRules {
  let rule = rules.get(locale);
  if (!rule) {
    rule = new Intl.PluralRules(locale);
    rules.set(locale, rule);
  }
  return rule;
}

/** Which of Arabic's six categories a count falls in (one/two/few/many/other/zero). */
export function pluralCategory(locale: Locale, count: number): PluralCategory {
  return rulesFor(locale).select(count) as PluralCategory;
}

/** The wording for this count, falling back to `other` when a form is missing. */
export function pickPluralForm(forms: PluralForms, locale: Locale, count: number): string {
  return forms[pluralCategory(locale, count)] ?? forms.other;
}

/** Forms per Chinese key, per locale. Add an entry to make a counted string plural-aware. */
const FORMS: Record<string, Partial<Record<Locale, PluralForms>>> = {
  // Studio: how many scenes the motion video will use.
  '已选 {n} 个场景': {
    ar: {
      zero: 'لا مشاهد مختارة',
      one: 'مشهد واحد مختار',
      two: 'مشهدان مختاران',
      few: '{n} مشاهد مختارة',
      many: '{n} مشهدًا مختارًا',
      other: '{n} مشهد مختار',
    },
    en: { one: '1 scene selected', other: '{n} scenes selected' },
  },
  // Studio: rough total length of the assembled video.
  '总长约 {n} 秒': {
    ar: {
      zero: 'الطول الكلي نحو صفر ثانية',
      one: 'الطول الكلي ثانية واحدة تقريبًا',
      two: 'الطول الكلي ثانيتان تقريبًا',
      few: 'الطول الكلي نحو {n} ثوانٍ',
      many: 'الطول الكلي نحو {n} ثانية',
      other: 'الطول الكلي نحو {n} ثانية',
    },
    en: { one: 'Total length about 1 second', other: 'Total length about {n} seconds' },
  },
  // Media pool: how many assets were relinked by filename.
  '已从文件夹按文件名重链 {n} 个素材': {
    ar: {
      zero: 'لم تُعَد ربط أي مادة من المجلد',
      one: 'أُعيد ربط مادة واحدة من المجلد بالاسم',
      two: 'أُعيد ربط مادتين من المجلد بالاسم',
      few: 'أُعيد ربط {n} مواد من المجلد بالاسم',
      many: 'أُعيد ربط {n} مادة من المجلد بالاسم',
      other: 'أُعيد ربط {n} مادة من المجلد بالاسم',
    },
    en: { one: 'Relinked 1 asset from the folder by filename', other: 'Relinked {n} assets from the folder by filename' },
  },
  // Timeline: how many clips a selection or a preview covers.
  '{n} 个片段': {
    ar: {
      zero: 'لا مقاطع',
      one: 'مقطع واحد',
      two: 'مقطعان',
      few: '{n} مقاطع',
      many: '{n} مقطعًا',
      other: '{n} مقطع',
    },
    en: { one: '1 clip', other: '{n} clips' },
  },
  '已选择 {n} 个片段': {
    ar: {
      zero: 'لم يُحدَّد أي مقطع',
      one: 'حُدّد مقطع واحد',
      two: 'حُدّد مقطعان',
      few: 'حُدّدت {n} مقاطع',
      many: 'حُدّد {n} مقطعًا',
      other: 'حُدّد {n} مقطع',
    },
    en: { one: '1 clip selected', other: '{n} clips selected' },
  },
  '预览中 · {n} 个片段': {
    ar: {
      zero: 'جارٍ المعاينة · لا مقاطع',
      one: 'جارٍ المعاينة · مقطع واحد',
      two: 'جارٍ المعاينة · مقطعان',
      few: 'جارٍ المعاينة · {n} مقاطع',
      many: 'جارٍ المعاينة · {n} مقطعًا',
      other: 'جارٍ المعاينة · {n} مقطع',
    },
    en: { one: 'Previewing · 1 clip', other: 'Previewing · {n} clips' },
  },
  // Motion layers and the transparent MOV files they render to.
  '{n} 个动态图层': {
    ar: {
      zero: 'لا طبقات حركة',
      one: 'طبقة حركة واحدة',
      two: 'طبقتا حركة',
      few: '{n} طبقات حركة',
      many: '{n} طبقة حركة',
      other: '{n} طبقة حركة',
    },
    en: { one: '1 motion layer', other: '{n} motion layers' },
  },
  '{n} 个透明 MOV 文件': {
    ar: {
      zero: 'لا ملفات MOV شفافة',
      one: 'ملف MOV شفاف واحد',
      two: 'ملفا MOV شفافان',
      few: '{n} ملفات MOV شفافة',
      many: '{n} ملف MOV شفافًا',
      other: '{n} ملف MOV شفاف',
    },
    en: { one: '1 transparent MOV file', other: '{n} transparent MOV files' },
  },
  // Caption lane and line counts, rendered inside parentheses.
  '（{n} 车道）': {
    ar: {
      zero: ' (لا مسارات)',
      one: ' (مسار واحد)',
      two: ' (مساران)',
      few: ' ({n} مسارات)',
      many: ' ({n} مسارًا)',
      other: ' ({n} مسار)',
    },
    en: { one: ' (1 lane)', other: ' ({n} lanes)' },
  },
  '（{n} 句）': {
    ar: {
      zero: ' (لا أسطر)',
      one: ' (سطر واحد)',
      two: ' (سطران)',
      few: ' ({n} أسطر)',
      many: ' ({n} سطرًا)',
      other: ' ({n} سطر)',
    },
    en: { one: ' (1 line)', other: ' ({n} lines)' },
  },
  // Script-to-video result summary.
  '已在新序列「{name}」中生成 {n} 个场景（{s} 秒）。': {
    ar: {
      zero: 'أُنشئ التسلسل الجديد «{name}» دون مشاهد ({s} ثانية).',
      one: 'أُنشئ مشهد واحد ({s} ثانية) في التسلسل الجديد «{name}».',
      two: 'أُنشئ مشهدان ({s} ثانية) في التسلسل الجديد «{name}».',
      few: 'أُنشئت {n} مشاهد ({s} ثانية) في التسلسل الجديد «{name}».',
      many: 'أُنشئ {n} مشهدًا ({s} ثانية) في التسلسل الجديد «{name}».',
      other: 'أُنشئ {n} مشهد ({s} ثانية) في التسلسل الجديد «{name}».',
    },
    en: { one: 'Created 1 scene ({s} s) in the new sequence “{name}”.', other: 'Created {n} scenes ({s} s) in the new sequence “{name}”.' },
  },
  // Relative timestamps: Arabic has a dual and a separate 3-10 form.
  '{n} 分钟前': {
    ar: { zero: 'الآن', one: 'قبل دقيقة', two: 'قبل دقيقتين', few: 'قبل {n} دقائق', many: 'قبل {n} دقيقة', other: 'قبل {n} دقيقة' },
    en: { one: '1 min ago', other: '{n} min ago' },
  },
  '{n} 小时前': {
    ar: { zero: 'الآن', one: 'قبل ساعة', two: 'قبل ساعتين', few: 'قبل {n} ساعات', many: 'قبل {n} ساعة', other: 'قبل {n} ساعة' },
    en: { one: '1 hr ago', other: '{n} hr ago' },
  },
  '{n} 天前': {
    ar: { zero: 'اليوم', one: 'قبل يوم', two: 'قبل يومين', few: 'قبل {n} أيام', many: 'قبل {n} يومًا', other: 'قبل {n} يوم' },
    en: { one: '1 d ago', other: '{n} d ago' },
  },
  // Batch operations report how many clips they touched.
  '已将自动校色应用到 {n} 个片段': {
    ar: {
      zero: 'لم يُطبَّق تصحيح الألوان التلقائي على أي مقطع',
      one: 'طُبّق تصحيح الألوان التلقائي على مقطع واحد',
      two: 'طُبّق تصحيح الألوان التلقائي على مقطعين',
      few: 'طُبّق تصحيح الألوان التلقائي على {n} مقاطع',
      many: 'طُبّق تصحيح الألوان التلقائي على {n} مقطعًا',
      other: 'طُبّق تصحيح الألوان التلقائي على {n} مقطع',
    },
    en: { one: 'Applied auto color to 1 clip', other: 'Applied auto color to {n} clips' },
  },
  '已将背景填充应用到 {n} 个片段': {
    ar: {
      zero: 'لم يُطبَّق ملء الخلفية على أي مقطع',
      one: 'طُبّق ملء الخلفية على مقطع واحد',
      two: 'طُبّق ملء الخلفية على مقطعين',
      few: 'طُبّق ملء الخلفية على {n} مقاطع',
      many: 'طُبّق ملء الخلفية على {n} مقطعًا',
      other: 'طُبّق ملء الخلفية على {n} مقطع',
    },
    en: { one: 'Applied background fill to 1 clip', other: 'Applied background fill to {n} clips' },
  },
  // Export history and tool-call counters.
  '{n} 个导出': {
    ar: {
      zero: 'لا عمليات تصدير',
      one: 'تصدير واحد',
      two: 'تصديران',
      few: '{n} عمليات تصدير',
      many: '{n} تصديرًا',
      other: '{n} تصدير',
    },
    en: { one: '1 export', other: '{n} exports' },
  },
  '{n} 次': {
    ar: {
      zero: 'لا استدعاءات',
      one: 'استدعاء واحد',
      two: 'استدعاءان',
      few: '{n} استدعاءات',
      many: '{n} استدعاءً',
      other: '{n} استدعاء',
    },
    en: { one: '1 call', other: '{n} calls' },
  },
  // Images added to the pool, and how many assets a bundle carries.
  '已将 {n} 张图片加入媒体池（用时 {s} 秒）': {
    ar: {
      zero: 'لم تُضَف أي صورة إلى مجموعة الوسائط ({s} ثانية)',
      one: 'أُضيفت صورة واحدة إلى مجموعة الوسائط ({s} ثانية)',
      two: 'أُضيفت صورتان إلى مجموعة الوسائط ({s} ثانية)',
      few: 'أُضيفت {n} صور إلى مجموعة الوسائط ({s} ثانية)',
      many: 'أُضيفت {n} صورة إلى مجموعة الوسائط ({s} ثانية)',
      other: 'أُضيفت {n} صورة إلى مجموعة الوسائط ({s} ثانية)',
    },
    en: { one: 'Added 1 image to the media pool ({s} s)', other: 'Added {n} images to the media pool ({s} s)' },
  },
  '已导出「{name}」(含 {n} 个素材)': {
    ar: {
      zero: 'صُدّر «{name}» (دون مواد)',
      one: 'صُدّر «{name}» (يتضمن مادة واحدة)',
      two: 'صُدّر «{name}» (يتضمن مادتين)',
      few: 'صُدّر «{name}» (يتضمن {n} مواد)',
      many: 'صُدّر «{name}» (يتضمن {n} مادة)',
      other: 'صُدّر «{name}» (يتضمن {n} مادة)',
    },
    en: { one: 'Exported "{name}" (1 asset included)', other: 'Exported "{name}" ({n} assets included)' },
  },
  '已导入「{name}」;缺 {n} 个素材({list})': {
    ar: {
      zero: 'استُورد «{name}»؛ لا مواد مفقودة ({list})',
      one: 'استُورد «{name}»؛ مادة واحدة مفقودة ({list})',
      two: 'استُورد «{name}»؛ مادتان مفقودتان ({list})',
      few: 'استُورد «{name}»؛ {n} مواد مفقودة ({list})',
      many: 'استُورد «{name}»؛ {n} مادة مفقودة ({list})',
      other: 'استُورد «{name}»؛ {n} مادة مفقودة ({list})',
    },
    en: { one: 'Imported "{name}"; 1 asset missing ({list})', other: 'Imported "{name}"; {n} assets missing ({list})' },
  },
  // Failure counters and the MG render summary.
  ' · {n} 个失败': {
    ar: {
      zero: 'لا إخفاقات',
      one: 'إخفاق واحد',
      two: 'إخفاقان',
      few: '{n} إخفاقات',
      many: '{n} إخفاقًا',
      other: '{n} إخفاق',
    },
    en: { one: '1 failed', other: '{n} failed' },
  },
  '{n} 个MG动画 · ProRes 4444': {
    ar: {
      zero: 'لا رسوم MG متحركة · ProRes 4444',
      one: 'رسم MG متحرك واحد · ProRes 4444',
      two: 'رسمان MG متحركان · ProRes 4444',
      few: '{n} رسوم MG متحركة · ProRes 4444',
      many: '{n} رسم MG متحركًا · ProRes 4444',
      other: '{n} رسم MG متحرك · ProRes 4444',
    },
    en: { one: '1 MG animation · ProRes 4444', other: '{n} MG animations · ProRes 4444' },
  },
  // Reference images picked for an edit.
  '使用所选的 {n} 张图片作为参考（编辑）': {
    ar: {
      zero: 'استخدام الصور المحددة كمرجع (تحرير)',
      one: 'استخدام صورة واحدة محددة كمرجع (تحرير)',
      two: 'استخدام صورتين محددتين كمرجع (تحرير)',
      few: 'استخدام {n} صور محددة كمرجع (تحرير)',
      many: 'استخدام {n} صورة محددة كمرجع (تحرير)',
      other: 'استخدام {n} صورة محددة كمرجع (تحرير)',
    },
    en: { one: 'Use the 1 selected image as reference (edit)', other: 'Use the {n} selected images as reference (edit)' },
  },
  // Bare counters: the project list total and "n of total".
  '{n} 个': {
    ar: { zero: 'لا شيء', one: 'واحد', two: 'اثنان', few: '{n} عناصر', many: '{n} عنصرًا', other: '{n} عنصر' },
    en: { one: '1 total', other: '{n} total' },
  },
  '{n} / {total} 个': {
    ar: { zero: 'لا شيء من {total}', one: 'واحد من {total}', two: 'اثنان من {total}', few: '{n} من {total}', many: '{n} من {total}', other: '{n} من {total}' },
    en: { one: '1 of {total}', other: '{n} of {total}' },
  },
  // Motion-layer render failures and the tool-call failure summary.
  '{n} 个动态图层渲染失败，XML 已保留占位': {
    ar: {
      zero: 'لم يفشل رندر أي رسم متحرك؛ واحتُفظ بالعناصر النائبة في XML',
      one: 'فشل رندر رسم متحرك واحد؛ واحتُفظ بعنصر نائب في XML',
      two: 'فشل رندر رسمين متحركين؛ واحتُفظ بعنصرين نائبين في XML',
      few: 'فشل رندر {n} رسوم متحركة؛ واحتُفظ بعناصر نائبة في XML',
      many: 'فشل رندر {n} رسمًا متحركًا؛ واحتُفظ بعناصر نائبة في XML',
      other: 'فشل رندر {n} رسم متحرك؛ واحتُفظ بعناصر نائبة في XML',
    },
    en: { one: '1 motion layer failed to render; placeholders were kept in the XML', other: '{n} motion layers failed to render; placeholders were kept in the XML' },
  },
  '本轮有 {n} 个工具调用失败，模型已据此作答：{details}': {
    ar: {
      zero: 'لم يفشل أي استدعاء أداة في هذا التشغيل: {details}',
      one: 'فشل استدعاء أداة واحد في هذا التشغيل وأجاب النموذج واضعًا ذلك في الاعتبار: {details}',
      two: 'فشل استدعاءان في هذا التشغيل وأجاب النموذج واضعًا ذلك في الاعتبار: {details}',
      few: 'فشل {n} استدعاءات أدوات في هذا التشغيل وأجاب النموذج واضعًا ذلك في الاعتبار: {details}',
      many: 'فشل {n} استدعاء أداة في هذا التشغيل وأجاب النموذج واضعًا ذلك في الاعتبار: {details}',
      other: 'فشل {n} استدعاء أداة في هذا التشغيل وأجاب النموذج واضعًا ذلك في الاعتبار: {details}',
    },
    en: { one: 'In this run 1 tool call failed and the model answered with that in mind: {details}', other: 'In this run {n} tool calls failed and the model answered with that in mind: {details}' },
  },
  // Media pool and library counts the user reads at a glance.
  '{n} 个项目': {
    ar: { zero: 'لا عناصر', one: 'عنصر واحد', two: 'عنصران', few: '{n} عناصر', many: '{n} عنصرًا', other: '{n} عنصر' },
    en: { one: '1 item', other: '{n} items' },
  },
  '已选 {n}': {
    ar: { zero: 'لم يُحدَّد شيء', one: 'المحدد عنصر واحد', two: 'المحدد عنصران', few: 'المحدد {n} عناصر', many: 'المحدد {n} عنصرًا', other: 'المحدد {n} عنصر' },
    en: { one: 'Selected 1', other: 'Selected {n}' },
  },
  '已删 {n} 个文件': {
    ar: { zero: 'لم يُحذف أي ملف', one: 'حُذف ملف واحد', two: 'حُذف ملفان', few: 'حُذف {n} ملفات', many: 'حُذف {n} ملفًا', other: 'حُذف {n} ملف' },
    en: { one: 'Deleted 1 file', other: 'Deleted {n} files' },
  },
  '已跳过 {n} 个不支持的文件。': {
    ar: {
      zero: 'لم يُتخطَّ أي ملف غير مدعوم.',
      one: 'تُخطّي ملف واحد غير مدعوم.',
      two: 'تُخطّي ملفان غير مدعومين.',
      few: 'تُخطّيت {n} ملفات غير مدعومة.',
      many: 'تُخطّي {n} ملفًا غير مدعوم.',
      other: 'تُخطّي {n} من الملفات غير المدعومة.',
    },
    en: { one: 'Skipped 1 unsupported file.', other: 'Skipped {n} unsupported files.' },
  },
  '有 {n} 个素材无法解码，已跳过': {
    ar: {
      zero: 'لم يتعذّر فك ترميز أي مادة',
      one: 'تعذّر فك ترميز مادة واحدة وتُخطّيت',
      two: 'تعذّر فك ترميز مادتين وتُخطّيتا',
      few: 'تعذّر فك ترميز {n} مواد وتُخطّيت',
      many: 'تعذّر فك ترميز {n} مادة وتُخطّيت',
      other: 'تعذّر فك ترميز {n} من المواد وتُخطّيت',
    },
    en: { one: '1 asset could not be decoded and was skipped', other: '{n} assets could not be decoded and were skipped' },
  },
  '已接收并导入 {n} 个素材': {
    ar: {
      zero: 'لم يُستورد أي ملف مواد',
      one: 'استُورد ملف مواد واحد',
      two: 'استُورد ملفا مواد',
      few: 'استُوردت {n} من ملفات المواد',
      many: 'استُورد {n} ملف مواد',
      other: 'استُورد {n} من ملفات المواد',
    },
    en: { one: '1 media file received and imported', other: '{n} media files received and imported' },
  },
  // Timeline: syncing, audio alignment and effect badges.
  '已同步 {n} 个片段': {
    ar: { zero: 'لم يُزامَن أي مقطع', one: 'زُومن مقطع واحد', two: 'زُومن مقطعان', few: 'زُومنت {n} مقاطع', many: 'زُومن {n} مقطعًا', other: 'زُومن {n} مقطع' },
    en: { one: 'Synced 1 clip', other: 'Synced {n} clips' },
  },
  '对 {n} 个片段做音频对齐': {
    ar: {
      zero: 'لا مقاطع لمحاذاة صوتها',
      one: 'محاذاة صوت مقطع واحد',
      two: 'محاذاة صوت مقطعين',
      few: 'محاذاة صوت {n} مقاطع',
      many: 'محاذاة صوت {n} مقطعًا',
      other: 'محاذاة صوت {n} مقطع',
    },
    en: { one: 'Audio-align 1 clip', other: 'Audio-align {n} clips' },
  },
  '{n} 个有效跟踪点': {
    ar: {
      zero: 'لا نقاط تتبّع صالحة',
      one: 'نقطة تتبّع واحدة صالحة',
      two: 'نقطتا تتبّع صالحتان',
      few: '{n} نقاط تتبّع صالحة',
      many: '{n} نقطة تتبّع صالحة',
      other: '{n} نقطة تتبّع صالحة',
    },
    en: { one: '1 valid tracking point', other: '{n} valid tracking points' },
  },
  // Media search, transcripts and duration labels.
  '相关文本 {n} 处': {
    ar: { zero: 'لا نصوص ذات صلة', one: 'نص واحد ذو صلة', two: 'نصان ذوا صلة', few: '{n} نصوص ذات صلة', many: '{n} نصًا ذا صلة', other: '{n} نص ذو صلة' },
    en: { one: 'Related text (1)', other: 'Related text ({n})' },
  },
  '包含疑似背景音乐（已跳过 {n} 段）': {
    ar: {
      zero: 'تضمين موسيقى خلفية محتملة (لم يُتخطَّ أي مقطع)',
      one: 'تضمين موسيقى خلفية محتملة (تُخطّي مقطع واحد)',
      two: 'تضمين موسيقى خلفية محتملة (تُخطّي مقطعان)',
      few: 'تضمين موسيقى خلفية محتملة (تُخطّيت {n} مقاطع)',
      many: 'تضمين موسيقى خلفية محتملة (تُخطّي {n} مقطعًا)',
      other: 'تضمين موسيقى خلفية محتملة (تُخطّي {n} مقطع)',
    },
    en: { one: 'Include likely background music (1 clip skipped)', other: 'Include likely background music ({n} clips skipped)' },
  },
  '{n} 秒': {
    ar: { zero: 'صفر ثانية', one: 'ثانية واحدة', two: 'ثانيتان', few: '{n} ثوانٍ', many: '{n} ثانية', other: '{n} ثانية' },
    en: { one: '1s', other: '{n}s' },
  },
  // Missing/relinked media, library saves and exports, transcript listing,
  // thread count, applied-effect badge and the selection chip.
  '有 {n} 个素材丢失或无法加载。选择文件夹搜索，或从行内重新链接。': {
    ar: {
      zero: 'لا مواد مفقودة أو فاشلة التحميل.',
      one: 'مادة واحدة مفقودة أو فشل تحميلها. اختر مجلدًا للبحث، أو أعد الربط من كل صف.',
      two: 'مادتان مفقودتان أو فشل تحميلهما. اختر مجلدًا للبحث، أو أعد الربط من كل صف.',
      few: '{n} مواد مفقودة أو فشل تحميلها. اختر مجلدًا للبحث، أو أعد الربط من كل صف.',
      many: '{n} مادة مفقودة أو فشل تحميلها. اختر مجلدًا للبحث، أو أعد الربط من كل صف.',
      other: '{n} من المواد مفقودة أو فشل تحميلها. اختر مجلدًا للبحث، أو أعد الربط من كل صف.',
    },
    en: { one: '1 asset is missing or failed to load. Pick a folder to search, or relink from each row.', other: '{n} assets are missing or failed to load. Pick a folder to search, or relink from each row.' },
  },
  '已重链 {n} 个素材；未找到匹配的文件：{list}': {
    ar: {
      zero: 'لم تُعَد ربط أي مادة؛ ولم توجد ملفات مطابقة: {list}',
      one: 'أُعيد ربط مادة واحدة؛ ولم توجد ملفات مطابقة: {list}',
      two: 'أُعيد ربط مادتين؛ ولم توجد ملفات مطابقة: {list}',
      few: 'أُعيد ربط {n} مواد؛ ولم توجد ملفات مطابقة: {list}',
      many: 'أُعيد ربط {n} مادة؛ ولم توجد ملفات مطابقة: {list}',
      other: 'أُعيد ربط {n} من المواد؛ ولم توجد ملفات مطابقة: {list}',
    },
    en: { one: 'Relinked 1 asset; no matching files found: {list}', other: 'Relinked {n} assets; no matching files found: {list}' },
  },
  '已保存到资源库({n} 条内容)，可在对应分类直接使用': {
    ar: {
      zero: 'لم يُحفظ أي عنصر في مكتبة الموارد.',
      one: 'حُفظ في مكتبة الموارد (عنصر واحد). أصبح متاحًا الآن في فئته.',
      two: 'حُفظ في مكتبة الموارد (عنصران). أصبحا متاحين الآن في فئاتهما.',
      few: 'حُفظ في مكتبة الموارد ({n} عناصر). أصبحت متاحة الآن في فئاتها.',
      many: 'حُفظ في مكتبة الموارد ({n} عنصرًا). أصبحت متاحة الآن في فئاتها.',
      other: 'حُفظ في مكتبة الموارد ({n} عنصر). أصبحت متاحة الآن في فئاتها.',
    },
    en: { one: 'Saved to the resource library (1 item). It is now available in its category.', other: 'Saved to the resource library ({n} items). They are now available in their categories.' },
  },
  '已导出 {file}({n} 条内容)——可直接上传资源网站': {
    ar: {
      zero: 'صُدّر {file} (بلا عناصر) — لا شيء للرفع',
      one: 'صُدّر {file} (عنصر واحد) — جاهز للرفع إلى موقع الموارد',
      two: 'صُدّر {file} (عنصران) — جاهز للرفع إلى موقع الموارد',
      few: 'صُدّر {file} ({n} عناصر) — جاهز للرفع إلى موقع الموارد',
      many: 'صُدّر {file} ({n} عنصرًا) — جاهز للرفع إلى موقع الموارد',
      other: 'صُدّر {file} ({n} عنصر) — جاهز للرفع إلى موقع الموارد',
    },
    en: { one: 'Exported {file} (1 item) — ready to upload to the resource website', other: 'Exported {file} ({n} items) — ready to upload to the resource website' },
  },
  '已导出 {file}({n} 条内容)——分享该文件即可让他人安装': {
    ar: {
      zero: 'صُدّر {file} (بلا عناصر) — لا شيء لمشاركته',
      one: 'صُدّر {file} (عنصر واحد) — شارك هذا الملف ليتمكن الآخرون من تثبيته',
      two: 'صُدّر {file} (عنصران) — شارك هذا الملف ليتمكن الآخرون من تثبيتهما',
      few: 'صُدّر {file} ({n} عناصر) — شارك هذا الملف ليتمكن الآخرون من تثبيتها',
      many: 'صُدّر {file} ({n} عنصرًا) — شارك هذا الملف ليتمكن الآخرون من تثبيتها',
      other: 'صُدّر {file} ({n} عنصر) — شارك هذا الملف ليتمكن الآخرون من تثبيتها',
    },
    en: { one: 'Exported {file} (1 item) — share this file and others can install it', other: 'Exported {file} ({n} items) — share this file and others can install them' },
  },
  '列出全部 {n} 段正文（默认只看当前段，避免列表过长）': {
    ar: {
      zero: 'لا مقاطع لإظهارها',
      one: 'إظهار المقطع الوحيد كاملًا (الافتراضي يعرض المقطع الحالي فقط لإبقاء القائمة قصيرة)',
      two: 'إظهار المقطعين كاملين (الافتراضي يعرض المقطع الحالي فقط لإبقاء القائمة قصيرة)',
      few: 'إظهار كل المقاطع البالغة {n} كاملة (الافتراضي يعرض المقطع الحالي فقط لإبقاء القائمة قصيرة)',
      many: 'إظهار كل المقاطع البالغة {n} كاملة (الافتراضي يعرض المقطع الحالي فقط لإبقاء القائمة قصيرة)',
      other: 'إظهار كل المقاطع البالغة {n} كاملة (الافتراضي يعرض المقطع الحالي فقط لإبقاء القائمة قصيرة)',
    },
    en: { one: 'Show the single clip in full (default shows only the current clip to keep the list short)', other: 'Show all {n} clips in full (default shows only the current clip to keep the list short)' },
  },
  '{n} 线程': {
    ar: { zero: 'بلا خيوط', one: 'خيط واحد', two: 'خيطان', few: '{n} خيوط', many: '{n} خيطًا', other: '{n} خيط' },
    en: { one: '1 thread', other: '{n} threads' },
  },
  '已应用效果（{n}）': {
    ar: { zero: 'لا مؤثرات مطبقة', one: 'مؤثر واحد مطبق', two: 'مؤثران مطبقان', few: 'المؤثرات المطبقة ({n})', many: 'المؤثرات المطبقة ({n})', other: 'المؤثرات المطبقة ({n})' },
    en: { one: 'Applied effect (1)', other: 'Applied effects ({n})' },
  },
  '已选 {n} 个 · {size}': {
    ar: {
      zero: 'لم يُحدَّد شيء · {size}',
      one: 'المحدد عنصر واحد · {size}',
      two: 'المحدد عنصران · {size}',
      few: 'المحدد {n} عناصر · {size}',
      many: 'المحدد {n} عنصرًا · {size}',
      other: 'المحدد {n} عنصر · {size}',
    },
    en: { one: 'Selected 1 · {size}', other: '{n} selected · {size}' },
  },
  // Draft library, multicam, transcription and preview counts, folder-import
  // limits, sync-with-skips, the agent's tool-turn pause and audio length.
  '已导入 {n} 个草稿到草稿库': {
    ar: {
      zero: 'لم تُستورد أي مسودة في المكتبة',
      one: 'استُوردت مسودة واحدة في المكتبة',
      two: 'استُوردت مسودتان في المكتبة',
      few: 'استُوردت {n} مسودات في المكتبة',
      many: 'استُوردت {n} مسودة في المكتبة',
      other: 'استُوردت {n} مسودة في المكتبة',
    },
    en: { one: 'Imported 1 draft into the library', other: 'Imported {n} drafts into the library' },
  },
  '多机位组 · {n} 机位 · {method}': {
    ar: {
      zero: 'مجموعة كاميرات متعددة · بلا كاميرات · {method}',
      one: 'مجموعة كاميرات متعددة · كاميرا واحدة · {method}',
      two: 'مجموعة كاميرات متعددة · كاميرتان · {method}',
      few: 'مجموعة كاميرات متعددة · {n} كاميرات · {method}',
      many: 'مجموعة كاميرات متعددة · {n} كاميرا · {method}',
      other: 'مجموعة كاميرات متعددة · {n} كاميرا · {method}',
    },
    en: { one: 'Multicam group · 1 camera · {method}', other: 'Multicam group · {n} cameras · {method}' },
  },
  '转写 {alias}（{n} 段）': {
    ar: {
      zero: 'تفريغ {alias} (لا مقاطع)',
      one: 'تفريغ {alias} (مقطع واحد)',
      two: 'تفريغ {alias} (مقطعان)',
      few: 'تفريغ {alias} ({n} مقاطع)',
      many: 'تفريغ {alias} ({n} مقطعًا)',
      other: 'تفريغ {alias} ({n} من المقاطع)',
    },
    en: { one: 'Transcribe {alias} (1 clip)', other: 'Transcribe {alias} ({n} clips)' },
  },
  '试听成功 · {voice} · {n} 个词时间戳': {
    ar: {
      zero: 'نجحت المعاينة · {voice} · بلا توقيتات كلمات',
      one: 'نجحت المعاينة · {voice} · توقيت كلمة واحد',
      two: 'نجحت المعاينة · {voice} · توقيتا كلمتين',
      few: 'نجحت المعاينة · {voice} · {n} توقيتات كلمات',
      many: 'نجحت المعاينة · {voice} · {n} توقيت كلمة',
      other: 'نجحت المعاينة · {voice} · {n} توقيت كلمة',
    },
    en: { one: 'Preview OK · {voice} · 1 word timing', other: 'Preview OK · {voice} · {n} word timings' },
  },
  '单击试听 · 双击/点 + 或拖到时间线音轨 · 共 {n} 个音效': {
    ar: {
      zero: 'انقر للمعاينة · انقر نقرًا مزدوجًا / + / اسحب إلى مسار صوتي · بلا مؤثرات صوتية',
      one: 'انقر للمعاينة · انقر نقرًا مزدوجًا / + / اسحب إلى مسار صوتي · صوت واحد إجمالًا',
      two: 'انقر للمعاينة · انقر نقرًا مزدوجًا / + / اسحب إلى مسار صوتي · صوتان إجمالًا',
      few: 'انقر للمعاينة · انقر نقرًا مزدوجًا / + / اسحب إلى مسار صوتي · {n} أصوات إجمالًا',
      many: 'انقر للمعاينة · انقر نقرًا مزدوجًا / + / اسحب إلى مسار صوتي · {n} صوتًا إجمالًا',
      other: 'انقر للمعاينة · انقر نقرًا مزدوجًا / + / اسحب إلى مسار صوتي · {n} صوت إجمالًا',
    },
    en: { one: 'Click to preview · Double-click / + / drag onto an audio track · 1 sound total', other: 'Click to preview · Double-click / + / drag onto an audio track · {n} sounds total' },
  },
  '文件夹导入不完整：仅检查前 {n} 个文件。': {
    ar: {
      zero: 'استيراد المجلد جزئي: لم يُفحص أي ملف.',
      one: 'استيراد المجلد جزئي: فُحص ملف واحد فقط.',
      two: 'استيراد المجلد جزئي: فُحص ملفان فقط.',
      few: 'استيراد المجلد جزئي: فُحصت أول {n} ملفات فقط.',
      many: 'استيراد المجلد جزئي: فُحص أول {n} ملفًا فقط.',
      other: 'استيراد المجلد جزئي: فُحصت أول {n} من الملفات فقط.',
    },
    en: { one: 'Folder import is partial: only the first file was checked.', other: 'Folder import is partial: only the first {n} files were checked.' },
  },
  '文件夹导入不完整：已跳过超出 {n} 层的内容。': {
    ar: {
      zero: 'استيراد المجلد جزئي: تُخطّي كل المحتوى المتداخل.',
      one: 'استيراد المجلد جزئي: تُخطّي المحتوى الأعمق من مستوى واحد.',
      two: 'استيراد المجلد جزئي: تُخطّي المحتوى الأعمق من مستويين.',
      few: 'استيراد المجلد جزئي: تُخطّي المحتوى الأعمق من {n} مستويات.',
      many: 'استيراد المجلد جزئي: تُخطّي المحتوى الأعمق من {n} مستوى.',
      other: 'استيراد المجلد جزئي: تُخطّي المحتوى الأعمق من {n} مستوى.',
    },
    en: { one: 'Folder import is partial: content deeper than 1 level was skipped.', other: 'Folder import is partial: content deeper than {n} levels was skipped.' },
  },
  '已同步 {n} 个片段，跳过 {m} 个': {
    ar: {
      zero: 'لم يُزامَن أي مقطع، وتُخطّي {m}',
      one: 'زُومن مقطع واحد، وتُخطّي {m}',
      two: 'زُومن مقطعان، وتُخطّي {m}',
      few: 'زُومنت {n} مقاطع، وتُخطّي {m}',
      many: 'زُومن {n} مقطعًا، وتُخطّي {m}',
      other: 'زُومن {n} مقطع، وتُخطّي {m}',
    },
    en: { one: 'Synced 1 clip, skipped {m}', other: 'Synced {n} clips, skipped {m}' },
  },
  '已连续执行 {n} 轮工具，先停一下确认方向。': {
    ar: {
      zero: 'لم تُشغَّل أي دورة أدوات — توقف مؤقت لتأكيد الاتجاه.',
      one: 'شُغّلت دورة أدوات واحدة متتالية — توقف مؤقت لتأكيد الاتجاه.',
      two: 'شُغّلت دورتا أدوات متتاليتان — توقف مؤقت لتأكيد الاتجاه.',
      few: 'شُغّلت {n} دورات أدوات متتالية — توقف مؤقت لتأكيد الاتجاه.',
      many: 'شُغّلت {n} دورة أدوات متتالية — توقف مؤقت لتأكيد الاتجاه.',
      other: 'شُغّلت {n} دورة أدوات متتالية — توقف مؤقت لتأكيد الاتجاه.',
    },
    en: { one: 'Ran 1 consecutive tool turn — pausing to confirm direction.', other: 'Ran {n} consecutive tool turns — pausing to confirm direction.' },
  },
  '音频时长约 {n} 秒': {
    ar: {
      zero: 'مدة الصوت تقريبًا صفر ثانية',
      one: 'مدة الصوت تقريبًا ثانية واحدة',
      two: 'مدة الصوت تقريبًا ثانيتان',
      few: 'مدة الصوت تقريبًا {n} ثوانٍ',
      many: 'مدة الصوت تقريبًا {n} ثانية',
      other: 'مدة الصوت تقريبًا {n} ثانية',
    },
    en: { one: 'Audio length about 1 second', other: 'Audio length about {n} seconds' },
  },
  // Preview/analysis, multicam alignment, export readiness, orphan docs, the
  // caption-display notice and the export bundle that skipped missing assets.
  '已预览 {n} 个片段，{failed} 个分析失败': {
    ar: {
      zero: 'لم تُعايَن أي مقاطع؛ فشل تحليل {failed}',
      one: 'عُوين مقطع واحد؛ فشل تحليل {failed}',
      two: 'عُوين مقطعان؛ فشل تحليل {failed}',
      few: 'عُوينت {n} مقاطع؛ فشل تحليل {failed}',
      many: 'عُوين {n} مقطعًا؛ فشل تحليل {failed}',
      other: 'عُوين {n} مقطع؛ فشل تحليل {failed}',
    },
    en: { one: 'Previewed 1 clip; {failed} analysis failed', other: 'Previewed {n} clips; {failed} analysis failed' },
  },
  '对 {n} 个片段按时间码、采集时钟或音频依次对齐': {
    ar: {
      zero: 'لا مقاطع لمحاذاتها',
      one: 'محاذاة مقطع واحد بالرمز الزمني أو ساعة الالتقاط أو الصوت',
      two: 'محاذاة مقطعين بالرمز الزمني أو ساعة الالتقاط أو الصوت',
      few: 'محاذاة {n} مقاطع بالرمز الزمني أو ساعة الالتقاط أو الصوت',
      many: 'محاذاة {n} مقطعًا بالرمز الزمني أو ساعة الالتقاط أو الصوت',
      other: 'محاذاة {n} مقطع بالرمز الزمني أو ساعة الالتقاط أو الصوت',
    },
    en: { one: 'Align 1 clip by timecode, capture clock, or audio', other: 'Align {n} clips by timecode, capture clock, or audio' },
  },
  '导出素材未就绪：{n} 个素材仍是未完成的上传占位（可能因磁盘满或断网上传失败），请删除或重新导入这些素材：{list}': {
    ar: {
      zero: 'مواد التصدير غير جاهزة: لا مواد نائبة لرفع غير مكتمل. {list}',
      one: 'مواد التصدير غير جاهزة: مادة واحدة ما تزال عنصرًا نائبًا لرفع غير مكتمل (قد يكون الرفع فشل بسبب امتلاء القرص أو انقطاع الشبكة). احذفها أو أعد استيرادها: {list}',
      two: 'مواد التصدير غير جاهزة: مادتان ما تزالان عنصرين نائبين لرفع غير مكتمل (قد يكون الرفع فشل بسبب امتلاء القرص أو انقطاع الشبكة). احذفهما أو أعد استيرادهما: {list}',
      few: 'مواد التصدير غير جاهزة: {n} مواد ما تزال عناصر نائبة لرفع غير مكتمل (قد يكون الرفع فشل بسبب امتلاء القرص أو انقطاع الشبكة). احذفها أو أعد استيرادها: {list}',
      many: 'مواد التصدير غير جاهزة: {n} مادة ما تزال عناصر نائبة لرفع غير مكتمل (قد يكون الرفع فشل بسبب امتلاء القرص أو انقطاع الشبكة). احذفها أو أعد استيرادها: {list}',
      other: 'مواد التصدير غير جاهزة: {n} من المواد ما تزال عناصر نائبة لرفع غير مكتمل (قد يكون الرفع فشل بسبب امتلاء القرص أو انقطاع الشبكة). احذفها أو أعد استيرادها: {list}',
    },
    en: { one: 'Export media not ready: 1 asset is still an unfinished upload placeholder (upload may have failed due to disk full or network loss). Delete or re-import it: {list}', other: 'Export media not ready: {n} assets are still unfinished upload placeholders (upload may have failed due to disk full or network loss). Delete or re-import them: {list}' },
  },
  '已顺手清掉 {n} 份孤儿工程文档(测试残留)': {
    ar: {
      zero: 'لم تُحذف أي مستندات مشاريع يتيمة (بقايا اختبار)',
      one: 'حُذف أيضًا مستند مشروع يتيم واحد (بقايا اختبار)',
      two: 'حُذف أيضًا مستندا مشاريع يتيمين (بقايا اختبار)',
      few: 'حُذفت أيضًا {n} مستندات مشاريع يتيمة (بقايا اختبار)',
      many: 'حُذف أيضًا {n} مستند مشاريع يتيمًا (بقايا اختبار)',
      other: 'حُذف أيضًا {n} من مستندات المشاريع اليتيمة (بقايا اختبار)',
    },
    en: { one: 'Also purged 1 orphaned project doc (test leftovers)', other: 'Also purged {n} orphaned project docs (test leftovers)' },
  },
  '字幕显示（画面有 {n} 个文字素材，无字幕轨数据；关闭会一并隐藏）': {
    ar: {
      zero: 'عرض الترجمة المرئية (لا مواد نصية على الشاشة، ودون بيانات مسار ترجمة مرئية؛ إيقافه يخفيها أيضًا)',
      one: 'عرض الترجمة المرئية (مادة نصية واحدة على الشاشة، دون بيانات مسار ترجمة مرئية؛ إيقافه يخفيها أيضًا)',
      two: 'عرض الترجمة المرئية (مادتان نصيتان على الشاشة، دون بيانات مسار ترجمة مرئية؛ إيقافه يخفيها أيضًا)',
      few: 'عرض الترجمة المرئية ({n} مواد نصية على الشاشة، دون بيانات مسار ترجمة مرئية؛ إيقافه يخفيها أيضًا)',
      many: 'عرض الترجمة المرئية ({n} مادة نصية على الشاشة، دون بيانات مسار ترجمة مرئية؛ إيقافه يخفيها أيضًا)',
      other: 'عرض الترجمة المرئية ({n} مادة نصية على الشاشة، دون بيانات مسار ترجمة مرئية؛ إيقافه يخفيها أيضًا)',
    },
    en: { one: 'Caption display (1 text asset on screen, no caption track data; turning off hides it too)', other: 'Caption display ({n} text assets on screen, no caption track data; turning off hides them too)' },
  },
  '已导出「{name}」;{n} 个素材两端都取不到,未随包': {
    ar: {
      zero: 'صُدّر «{name}»؛ لا أصول غير متاحة، كلها ضُّمّنت',
      one: 'صُدّر «{name}»؛ أصل واحد غير متاح في أيٍّ من الطرفين، لم يُضمَّن',
      two: 'صُدّر «{name}»؛ أصلان غير متاحين في أيٍّ من الطرفين، لم يُضمَّنا',
      few: 'صُدّر «{name}»؛ {n} أصول غير متاحة في أيٍّ من الطرفين، لم تُضمَّن',
      many: 'صُدّر «{name}»؛ {n} أصلًا غير متاح في أيٍّ من الطرفين، لم يُضمَّن',
      other: 'صُدّر «{name}»؛ {n} أصل غير متاح في أيٍّ من الطرفين، لم يُضمَّن',
    },
    en: { one: 'Exported "{name}"; 1 asset unavailable on both ends, not bundled', other: 'Exported "{name}"; {n} assets unavailable on both ends, not bundled' },
  },
  // RAM, studio total length, the two multilingual transcription modes and the
  // FCPXML background-fill note.
  '{n} GB 内存': {
    ar: {
      zero: 'صفر غيغابايت من ذاكرة RAM',
      one: 'غيغابايت واحد من ذاكرة RAM',
      two: 'غيغابايتان من ذاكرة RAM',
      few: '{n} غيغابايت من ذاكرة RAM',
      many: '{n} غيغابايت من ذاكرة RAM',
      other: '{n} غيغابايت من ذاكرة RAM',
    },
    en: { one: '1 GB RAM', other: '{n} GB RAM' },
  },
  '总时长约 {n} 秒': {
    ar: {
      zero: 'الطول الكلي تقريبًا صفر ثانية',
      one: 'الطول الكلي تقريبًا ثانية واحدة',
      two: 'الطول الكلي تقريبًا ثانيتان',
      few: 'الطول الكلي تقريبًا {n} ثوانٍ',
      many: 'الطول الكلي تقريبًا {n} ثانية',
      other: 'الطول الكلي تقريبًا {n} ثانية',
    },
    en: { one: 'Total length about 1 second', other: 'Total length about {n} seconds' },
  },
  '多语言词级转写 · 本地模型 · 该轨共 {n} 段会逐段转写（免费、离线、素材不出本机）。转写后可点词删减（删词=剪音频）。': {
    ar: {
      zero: 'تفريغ متعدد اللغات على مستوى الكلمة · نموذج على الجهاز · لا مقاطع في هذا المسار لتفريغها (مجاني، دون اتصال، المواد تبقى على هذا الجهاز). ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
      one: 'تفريغ متعدد اللغات على مستوى الكلمة · نموذج على الجهاز · يُفرَّغ مقطع واحد في هذا المسار (مجاني، دون اتصال، المواد تبقى على هذا الجهاز). ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
      two: 'تفريغ متعدد اللغات على مستوى الكلمة · نموذج على الجهاز · يُفرَّغ مقطعان في هذا المسار (مجاني، دون اتصال، المواد تبقى على هذا الجهاز). ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
      few: 'تفريغ متعدد اللغات على مستوى الكلمة · نموذج على الجهاز · تُفرَّغ {n} مقاطع من هذا المسار واحدًا تلو الآخر (مجاني، دون اتصال، المواد تبقى على هذا الجهاز). ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
      many: 'تفريغ متعدد اللغات على مستوى الكلمة · نموذج على الجهاز · تُفرَّغ {n} مقطعًا من هذا المسار واحدًا تلو الآخر (مجاني، دون اتصال، المواد تبقى على هذا الجهاز). ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
      other: 'تفريغ متعدد اللغات على مستوى الكلمة · نموذج على الجهاز · تُفرَّغ كل مقاطع هذا المسار البالغة {n} واحدًا تلو الآخر (مجاني، دون اتصال، المواد تبقى على هذا الجهاز). ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
    },
    en: { one: 'Multilingual word-level transcription · on-device model · the single clip on this track transcribes on its own (free, offline, media stays on this machine). Then click words to cut them (delete a word = cut the audio).', other: 'Multilingual word-level transcription · on-device model · all {n} clips on this track transcribe one by one (free, offline, media stays on this machine). Then click words to cut them (delete a word = cut the audio).' },
  },
  '多语言词级转写 · 说话人分离 · 该轨共 {n} 段会逐段上传。转写后可点词删减（删词=剪音频）。': {
    ar: {
      zero: 'تفريغ متعدد اللغات على مستوى الكلمة · فصل المتحدثين · لا مقاطع في هذا المسار لرفعها. ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
      one: 'تفريغ متعدد اللغات على مستوى الكلمة · فصل المتحدثين · يُرفع مقطع واحد في هذا المسار. ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
      two: 'تفريغ متعدد اللغات على مستوى الكلمة · فصل المتحدثين · يُرفع مقطعان في هذا المسار. ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
      few: 'تفريغ متعدد اللغات على مستوى الكلمة · فصل المتحدثين · تُرفع {n} مقاطع من هذا المسار واحدًا تلو الآخر. ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
      many: 'تفريغ متعدد اللغات على مستوى الكلمة · فصل المتحدثين · تُرفع {n} مقطعًا من هذا المسار واحدًا تلو الآخر. ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
      other: 'تفريغ متعدد اللغات على مستوى الكلمة · فصل المتحدثين · تُرفع كل مقاطع هذا المسار البالغة {n} واحدًا تلو الآخر. ثم انقر الكلمات لقصها (حذف كلمة = قص الصوت).',
    },
    en: { one: 'Multilingual word-level transcription · speaker diarization · the single clip on this track uploads on its own. Then click words to cut them (delete a word = cut the audio).', other: 'Multilingual word-level transcription · speaker diarization · all {n} clips on this track upload one by one. Then click words to cut them (delete a word = cut the audio).' },
  },
  'OpenChatCut 会把 {n} 个片段的背景填充开关与百分比写入 FCPXML 元数据，但目标剪辑软件不会据此还原模糊图层；如需完全一致，请同时导出成片。': {
    ar: {
      zero: 'يكتب OpenChatCut مفتاح تعبئة الخلفية ونسبتها المئوية في بيانات FCPXML الوصفية، لكن محرر الوجهة لن يعيد بناء الطبقة المموهة منها. صدّر أيضًا نسخة فيديو رئيسية لمطابقة بصرية تامة.',
      one: 'يكتب OpenChatCut مفتاح تعبئة الخلفية ونسبتها المئوية لمقطع واحد في بيانات FCPXML الوصفية، لكن محرر الوجهة لن يعيد بناء الطبقة المموهة منها. صدّر أيضًا نسخة فيديو رئيسية لمطابقة بصرية تامة.',
      two: 'يكتب OpenChatCut مفتاح تعبئة الخلفية ونسبتها المئوية لمقطعين في بيانات FCPXML الوصفية، لكن محرر الوجهة لن يعيد بناء الطبقة المموهة منها. صدّر أيضًا نسخة فيديو رئيسية لمطابقة بصرية تامة.',
      few: 'يكتب OpenChatCut مفتاح تعبئة الخلفية ونسبتها المئوية لعدد {n} من المقاطع في بيانات FCPXML الوصفية، لكن محرر الوجهة لن يعيد بناء الطبقة المموهة منها. صدّر أيضًا نسخة فيديو رئيسية لمطابقة بصرية تامة.',
      many: 'يكتب OpenChatCut مفتاح تعبئة الخلفية ونسبتها المئوية لعدد {n} مقطعًا في بيانات FCPXML الوصفية، لكن محرر الوجهة لن يعيد بناء الطبقة المموهة منها. صدّر أيضًا نسخة فيديو رئيسية لمطابقة بصرية تامة.',
      other: 'يكتب OpenChatCut مفتاح تعبئة الخلفية ونسبتها المئوية لعدد {n} من المقاطع في بيانات FCPXML الوصفية، لكن محرر الوجهة لن يعيد بناء الطبقة المموهة منها. صدّر أيضًا نسخة فيديو رئيسية لمطابقة بصرية تامة.',
    },
    en: { one: 'OpenChatCut writes the background-fill toggle and percentage for 1 clip into FCPXML metadata, but the destination editor will not reconstruct the blurred layer from it. Export a video master as well for an exact visual match.', other: 'OpenChatCut writes the background-fill toggle and percentage for {n} clips into FCPXML metadata, but the destination editor will not reconstruct the blurred layer from it. Export a video master as well for an exact visual match.' },
  },
};

/** Forms for this key and locale, or undefined when the string is not counted. */
export function pluralFormsFor(key: string, locale: Locale): PluralForms | undefined {
  return FORMS[key]?.[locale];
}

/** Keys that have plural forms — the verify uses it to keep the table honest. */
export function pluralKeys(): string[] {
  return Object.keys(FORMS);
}
