// AR dictionary (field fragmentation, key = Chinese original text). Data files are exempt from the upper limit of row count.
// Source: src/editor/types.ts UI label of top-level constant (the constant body remains in Chinese, and the usage package is t(label)).
// The dynamic label v1 of undo historical/project data stored in reduce/store does not enter i18n (see the scanning rules).
export default {
  // ZOOM_SHAPE_LABELS
  '冲击': 'اندفاع',
  '推进拉回': 'دفع ثم سحب للخلف',
  '慢推': 'دفع بطيء',
  '瞬时': 'فوري',
  '拉远': 'إبعاد',
  '缓入推近': 'دفع بتسارع تدريجي',
  '弹性推近': 'دفع مرن',
  '快切推近': 'دفع سريع خاطف',
  '心跳脉冲': 'نبضة',
  '甩入推近': 'دفع بانزلاق سريع',
  // TRANSITION_LABELS
  '推进转场': 'تقريب تمهيدي',
  '白色划线转场': 'مسح بخط نظيف',
  '叠化转场': 'تلاشٍ متقاطع',
  '闪黑转场': 'تعتيم إلى الأسود',
  '闪白转场': 'وميض',
  '冲击抖动转场': 'اهتزاز عند الاصطدام',
  '叠加转场': 'مزج لوما',
  '光溶转场': 'ذوبان عضوي',
  '翻页转场': 'قلب الصفحة',
  '焦点转场': 'تغيير التركيز',
  '柔化擦除转场': 'مسح ناعم',
  '甩镜转场': 'تحريك سريع للكاميرا',
  '圆形擦除转场': 'مسح دائري',
  '人声分离失败，未修改任何片段。': 'فشل عزل الصوت؛ لم تُعدَّل أي مقاطع.',
  '响度分析失败，未修改任何片段。': 'فشل تحليل مستوى الصوت؛ لم تُعدَّل أي مقاطع.',
  '所选片段的源素材已变化，旧的人声分离结果已丢弃。请重试。': 'تغيّرت الوسائط المصدر؛ حُذفت نتيجة فصل الصوت السابقة. حاول مرة أخرى.',
  // The saved-version name prefix (shortcuts/useEditorActions.ts).
  '版本': 'الإصدار',
} as Record<string, string>;
