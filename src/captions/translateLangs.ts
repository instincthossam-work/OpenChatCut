// Caption translation targets, shared by the captions workspace (bilingual
// second line) and the track-header style menu. Arabic is first: this is an
// Arabic-first editor, and translating a foreign voiceover INTO Arabic is the
// primary use case — it was missing from both lists. `id` is the language
// name handed to the translation prompt (native name, like the others);
// `label` is the i18n key for the localized display name.
export const CAPTION_TRANSLATE_TARGETS: { id: string; label: string }[] = [
  { id: 'العربية', label: '阿拉伯文' },
  { id: 'English', label: '英文' },
  { id: '日本語', label: '日文' },
  { id: 'Español', label: '西班牙文' },
  { id: 'Français', label: '法文' },
  { id: '한국어', label: '韩文' },
];

/** Per-cue translate submenu (right-click a caption cue): native name + flag.
 * Arabic first, like every other translate list — this third list was missing it. */
export const CAPTION_CUE_TRANSLATION_LANGS: { label: string; flag: string }[] = [
  { label: 'العربية', flag: '🇪🇬' },
  { label: 'English', flag: '🇺🇸' },
  { label: '日本語', flag: '🇯🇵' },
  { label: '한국어', flag: '🇰🇷' },
  { label: 'Español', flag: '🇪🇸' },
  { label: 'Français', flag: '🇫🇷' },
  { label: 'Deutsch', flag: '🇩🇪' },
  { label: 'Português', flag: '🇵🇹' },
];

/** Native language names for the style-menu translate submenu (buttons show the native name). */
export const CAPTION_TRANSLATE_LANG_NAMES: string[] = [
  'العربية', 'English', '日本語', '한국어', 'Español', 'Français', 'Deutsch', 'Português',
];
