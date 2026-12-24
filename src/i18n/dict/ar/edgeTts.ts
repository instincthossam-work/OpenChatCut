// AR dictionary — Edge TTS settings page (key = the Chinese original text, same key space as en/).
// This provider is the Egyptian-Arabic path, so its copy is written for Arabic first.
export default {
  'Edge TTS（免费）': 'Edge TTS (مجاني)',
  'Edge TTS（免费 · 非官方接口）': 'Edge TTS (مجاني · واجهة غير رسمية)',
  '微软 Edge「朗读」免费语音，埃及阿拉伯语效果好；同时保存逐词时间轴（words.json），字幕无需再转写。无需 API Key，但必须先确认风险提示。':
    'أصوات «القراءة بصوت عالٍ» المجانية من Microsoft Edge، وأداؤها جيد في العربية المصرية. يُحفظ أيضاً توقيت كل كلمة (words.json)، فلا تحتاج الترجمات إلى تفريغ. لا يلزم مفتاح API، لكن يجب قبول تحذير المخاطر أولاً.',
  '默认音色': 'الصوت الافتراضي',
  '建议列表为阿拉伯语音色（ar-EG 为埃及口音）；也可以填写其它 Edge 语音 ID，如 en-US-AriaNeural。':
    'القائمة المقترحة أصوات عربية (ar-EG هي اللكنة المصرية)؛ ويمكنك إدخال أي معرّف صوت Edge آخر، مثل en-US-AriaNeural.',
  '试听音色': 'معاينة الصوت',
  '试听中…': 'جارٍ المعاينة…',
  '试听失败 ({n})': 'فشلت المعاينة ({n})',
  '试听成功 · {voice} · {n} 个词时间戳': 'نجحت المعاينة · {voice} · {n} توقيت كلمة',
  '用当前音色合成一句阿拉伯语示例并播放（会连接微软服务器）': 'يولّد ويشغّل مقطعاً عربياً قصيراً بالصوت الحالي (يتصل بخوادم Microsoft)',
} as Record<string, string>;
