// Static Arabic voice catalog for the free Edge TTS provider (server + settings UI).
// Ids follow the Microsoft Edge "Read Aloud" voice list; the Egyptian pair is first.

export interface EdgeVoice { readonly id: string; readonly locale: string; readonly gender: 'Female' | 'Male' }

export const EDGE_DEFAULT_VOICE = 'ar-EG-SalmaNeural';

export const EDGE_ARABIC_VOICES: readonly EdgeVoice[] = [
  { id: 'ar-EG-SalmaNeural', locale: 'ar-EG', gender: 'Female' },
  { id: 'ar-EG-ShakirNeural', locale: 'ar-EG', gender: 'Male' },
  { id: 'ar-SA-ZariyahNeural', locale: 'ar-SA', gender: 'Female' },
  { id: 'ar-SA-HamedNeural', locale: 'ar-SA', gender: 'Male' },
  { id: 'ar-AE-FatimaNeural', locale: 'ar-AE', gender: 'Female' },
  { id: 'ar-AE-HamdanNeural', locale: 'ar-AE', gender: 'Male' },
  { id: 'ar-KW-NouraNeural', locale: 'ar-KW', gender: 'Female' },
  { id: 'ar-KW-FahedNeural', locale: 'ar-KW', gender: 'Male' },
  { id: 'ar-QA-AmalNeural', locale: 'ar-QA', gender: 'Female' },
  { id: 'ar-QA-MoazNeural', locale: 'ar-QA', gender: 'Male' },
  { id: 'ar-BH-LailaNeural', locale: 'ar-BH', gender: 'Female' },
  { id: 'ar-BH-AliNeural', locale: 'ar-BH', gender: 'Male' },
  { id: 'ar-OM-AyshaNeural', locale: 'ar-OM', gender: 'Female' },
  { id: 'ar-OM-AbdullahNeural', locale: 'ar-OM', gender: 'Male' },
  { id: 'ar-YE-MaryamNeural', locale: 'ar-YE', gender: 'Female' },
  { id: 'ar-YE-SalehNeural', locale: 'ar-YE', gender: 'Male' },
  { id: 'ar-JO-SanaNeural', locale: 'ar-JO', gender: 'Female' },
  { id: 'ar-JO-TaimNeural', locale: 'ar-JO', gender: 'Male' },
  { id: 'ar-LB-LaylaNeural', locale: 'ar-LB', gender: 'Female' },
  { id: 'ar-LB-RamiNeural', locale: 'ar-LB', gender: 'Male' },
  { id: 'ar-SY-AmanyNeural', locale: 'ar-SY', gender: 'Female' },
  { id: 'ar-SY-LaithNeural', locale: 'ar-SY', gender: 'Male' },
  { id: 'ar-IQ-RanaNeural', locale: 'ar-IQ', gender: 'Female' },
  { id: 'ar-IQ-BasselNeural', locale: 'ar-IQ', gender: 'Male' },
  { id: 'ar-LY-ImanNeural', locale: 'ar-LY', gender: 'Female' },
  { id: 'ar-LY-OmarNeural', locale: 'ar-LY', gender: 'Male' },
  { id: 'ar-TN-ReemNeural', locale: 'ar-TN', gender: 'Female' },
  { id: 'ar-TN-HediNeural', locale: 'ar-TN', gender: 'Male' },
  { id: 'ar-DZ-AminaNeural', locale: 'ar-DZ', gender: 'Female' },
  { id: 'ar-DZ-IsmaelNeural', locale: 'ar-DZ', gender: 'Male' },
  { id: 'ar-MA-MounaNeural', locale: 'ar-MA', gender: 'Female' },
  { id: 'ar-MA-JamalNeural', locale: 'ar-MA', gender: 'Male' },
];
