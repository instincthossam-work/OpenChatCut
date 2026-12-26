// Every supported interface language in its own script, for the language menu.
// A user looking for their language should recognise it written the way they
// write it, not translated into the language they cannot read yet.
import type { Locale } from './locale';

export const NATIVE_LANGUAGE_NAMES: Readonly<Record<Locale, string>> = {
  ar: 'العربية',
  zh: '中文',
  en: 'English',
  it: 'Italiano',
  ru: 'Русский',
};

/** The one-character mark shown on the closed pill. */
export const LANGUAGE_MARKS: Readonly<Record<Locale, string>> = {
  ar: 'ع',
  zh: '中',
  en: 'EN',
  it: 'IT',
  ru: 'RU',
};
