// Digits in the interface.
//
// Every number the editor draws — timecodes, media durations, ratios, sizes — is
// written with Latin digits. Formatting a count or a date through the OS locale
// breaks that: on an Arabic or Persian system `toLocaleString()` returns
// Arabic-Indic digits, so a token count reads ١٢٣ next to a timecode that reads
// 123. These helpers keep the numbering system fixed while leaving the date
// format to the system.
import { getLocale, type Locale } from './locale';

const LATIN = 'latn';

/** The BCP-47 tag the interface language formats dates with. */
export function uiLocale(locale: Locale = getLocale()): string {
  return locale === 'zh' ? 'zh-CN' : locale;
}

export function formatUiNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
  return new Intl.NumberFormat(undefined, { numberingSystem: LATIN, ...options }).format(value);
}

/**
 * A date in the interface language, still with Latin digits. The interface
 * language, not the OS one: an Arabic reader expects the Arabic month names and
 * date order even when the system is set to English, and the digits stay the
 * ones the rest of the editor draws.
 */
export function formatUiDate(
  value: number | Date,
  options: Intl.DateTimeFormatOptions = {},
  locale: Locale = getLocale(),
): string {
  return new Date(value).toLocaleString(uiLocale(locale), { numberingSystem: LATIN, ...options });
}
