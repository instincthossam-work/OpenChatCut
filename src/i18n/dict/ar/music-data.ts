// AR data dictionary: Arabic display names for music-analysis tags
// (genre/mood/instrument/usage from the CLAP prototype profile).
// Canonical English labels stay in project data; tData() reads this in ar
// state so the music analysis badge is Arabic-first like the rest of the UI.
export default {
  // genre
  electronic: 'إلكتروني',
  rock: 'روك',
  'hip-hop': 'هيب هوب',
  pop: 'بوب',
  orchestral: 'أوركسترالي',
  acoustic: 'أكوستيك',
  jazz: 'جاز',
  ambient: 'أمبينت',
  // mood
  energetic: 'مليء بالطاقة',
  calm: 'هادئ',
  tense: 'متوتر',
  romantic: 'رومانسي',
  dreamy: 'حالم',
  playful: 'مرح',
  melancholic: 'حزين',
  epic: 'ملحمي',
  // instrument
  vocal: 'غناء',
  instrumental: 'موسيقى فقط',
  guitar: 'غيتار',
  piano: 'بيانو',
  strings: 'وتريات',
  drums: 'طبول',
  synth: 'سينث',
  brass: 'نحاسيات',
  // usage
  vlog: 'فلوغ',
  travel: 'سفر',
  trailer: 'إعلان تشويقي',
  corporate: 'شركات',
  wedding: 'أفراح',
  sports: 'رياضة',
  suspense: 'تشويق',
  background: 'موسيقى خلفية',
} as Record<string, string>;
