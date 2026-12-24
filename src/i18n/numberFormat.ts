// Digits in the interface.
//
// Every number the editor draws — timecodes, media durations, ratios, sizes — is
// written with Latin digits. Formatting a count or a date through the OS locale
// breaks that: on an Arabic or Persian system `toLocaleString()` returns
// Arabic-Indic digits, so a token count reads ١٢٣ next to a timecode that reads
// 123. These helpers keep the numbering system fixed while leaving the date
// format to the system.
const LATIN = 'latn';

export function formatUiNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
  return new Intl.NumberFormat(undefined, { numberingSystem: LATIN, ...options }).format(value);
}

export function formatUiDate(value: number | Date, options: Intl.DateTimeFormatOptions = {}): string {
  return new Date(value).toLocaleString(undefined, { numberingSystem: LATIN, ...options });
}
