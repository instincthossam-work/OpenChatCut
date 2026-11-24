// Egyptian-Arabic creator sentences for the local ASR benchmark. References
// use the spelling an Egyptian creator would caption with (dialect forms,
// English platform loanwords in Arabic script, numbers as spoken words).
//
// `heldOut` sentences keep their content words out of EGYPTIAN_ARABIC_PROMPT
// (desktop/native-asr-decode.ts), so a gain there is not the prompt simply
// spelling the answer; run-bench.ts reports them separately.

export interface BenchSentence {
  readonly id: string;
  readonly text: string;
  readonly voice: 'ar-EG-SalmaNeural' | 'ar-EG-ShakirNeural';
  readonly heldOut: boolean;
}

export const EGYPTIAN_BENCH_SET: readonly BenchSentence[] = [
  { id: 's01', voice: 'ar-EG-SalmaNeural', heldOut: false, text: 'النهارده هنتكلم عن أسهل طريقة تعمل بيها فيديو على تيك توك' },
  { id: 's02', voice: 'ar-EG-ShakirNeural', heldOut: false, text: 'لو الفيديو عجبك متنساش تعمل لايك وتشترك في القناة' },
  { id: 's03', voice: 'ar-EG-SalmaNeural', heldOut: false, text: 'أنا بقالي تلات سنين بعمل محتوى على يوتيوب' },
  { id: 's04', voice: 'ar-EG-ShakirNeural', heldOut: true, text: 'الموبايل ده سعره خمستاشر ألف جنيه بس الكاميرا بتاعته جامدة جدا' },
  { id: 's05', voice: 'ar-EG-SalmaNeural', heldOut: false, text: 'يا جماعة بجد مش مصدق إن القناة وصلت مية ألف مشترك' },
  { id: 's06', voice: 'ar-EG-ShakirNeural', heldOut: true, text: 'خلينا نبدأ على طول من غير ما نضيع وقت' },
  { id: 's07', voice: 'ar-EG-SalmaNeural', heldOut: true, text: 'هو فين الشاحن؟ أنا مش لاقيه خالص' },
  { id: 's08', voice: 'ar-EG-ShakirNeural', heldOut: false, text: 'إمبارح نزلت ريلز على إنستجرام وجاب نص مليون مشاهدة' },
  { id: 's09', voice: 'ar-EG-SalmaNeural', heldOut: false, text: 'اكتبولي في الكومنتات عايزين الفيديو الجاي يبقى عن إيه' },
  { id: 's10', voice: 'ar-EG-ShakirNeural', heldOut: true, text: 'الإضاءة دي مش حلوة، هات الرينج لايت من جوه' },
  { id: 's11', voice: 'ar-EG-SalmaNeural', heldOut: true, text: 'أول خطوة افتح البرنامج واختار المونتاج من فوق' },
  { id: 's12', voice: 'ar-EG-ShakirNeural', heldOut: false, text: 'ده أحسن مايك اشتريته لحد دلوقتي وسعره معقول' },
  { id: 's13', voice: 'ar-EG-SalmaNeural', heldOut: true, text: 'متقلقش، الموضوع سهل خالص ومش محتاج خبرة' },
  { id: 's14', voice: 'ar-EG-ShakirNeural', heldOut: false, text: 'الساعة عشرة بالليل هيبقى في لايف على فيسبوك' },
  { id: 's15', voice: 'ar-EG-SalmaNeural', heldOut: false, text: 'شير الفيديو مع صحابك عشان يوصل لناس أكتر' },
];
