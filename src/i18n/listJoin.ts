/**
 * Separators for lists that are built at runtime.
 *
 * Chinese joins a list with 、 and clauses with ；. Those marks are wrong in
 * every other language, and inside Arabic they are also a bidi hazard: they are
 * neutral characters, so they land on whichever side the paragraph direction
 * chooses. Each locale gets its own mark here.
 */
import type { Locale } from './locale';

const LIST: Record<Locale, string> = {
  zh: '\u3001', // 、
  en: ', ',
  it: ', ',
  ru: ', ',
  ar: '\u060c ', // ،
};

const CLAUSE: Record<Locale, string> = {
  zh: '\uff1b', // ；
  en: '; ',
  it: '; ',
  ru: '; ',
  ar: '\u061b ', // ؛
};

export function listSeparator(locale: Locale): string {
  return LIST[locale] ?? LIST.en;
}

export function clauseSeparator(locale: Locale): string {
  return CLAUSE[locale] ?? CLAUSE.en;
}

/** Join items the way the interface language writes a list. */
export function joinList(items: readonly string[], locale: Locale): string {
  return items.join(listSeparator(locale));
}
