/**
 * Locale-aware folding for the library's search fields.
 *
 * Arabic spells one word several ways: أحمد / احمد / آحمد, مصطفى / مصطفي, and a
 * vowel mark may sit on any letter. A phone keyboard rarely produces the exact
 * spelling a filename or a transcript carries, so both sides are folded before
 * they are compared: letter variants unify, marks and tatweel drop out, and
 * Arabic-Indic digits become ASCII so «٣» finds «3».
 *
 * The fold keeps the letters of every script, so a Russian or Chinese query
 * still matches itself, and the previous behaviour of ignoring punctuation and
 * spaces in transcripts is preserved.
 */
import type { Locale } from './locale';

/** Harakat, Quranic marks and the superscript alef: written, never typed in a search box. */
const MARKS = /\p{M}+/gu;
/** Tatweel is decoration inside a word and never part of its spelling. */
const TATWEEL = /\u0640+/g;
/** Letters that only differ from their base letter by a hamza or a dots-free tail. */
const VARIANTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/[\u0622\u0623\u0625\u0671]/g, '\u0627'], // آ أ إ ٱ → ا
  [/[\u0649]/g, '\u064a'], // ى → ي
  [/[\u0629]/g, '\u0647'], // ة → ه
];
const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EASTERN_ARABIC = /[\u06f0-\u06f9]/g;
const NOT_WORD = /[^\p{Letter}\p{Number}]+/gu;

/** Fold one string to its searchable skeleton, keeping its letters. */
export function foldArabic(value: string): string {
  let folded = value.normalize('NFKD').replace(MARKS, '').replace(TATWEEL, '');
  for (const [pattern, replacement] of VARIANTS) folded = folded.replace(pattern, replacement);
  return folded
    .replace(ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(EASTERN_ARABIC, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

/** Everything a query or a haystack keeps: letters and digits, in any script, no case, no punctuation. */
export function searchFold(value: string): string {
  return foldArabic(value.toLowerCase()).replace(NOT_WORD, '');
}

/** Does `text` contain `query` once both are folded? An empty query matches everything. */
export function matchesSearch(text: string, query: string): boolean {
  const folded = searchFold(query);
  return !folded || searchFold(text).includes(folded);
}

/** The collation a name sort should use: the interface language, not a fixed one. */
export function collationLocale(locale: Locale): string {
  return locale === 'zh' ? 'zh-CN' : locale;
}
