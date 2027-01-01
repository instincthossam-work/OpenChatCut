// Counted phrases in Arabic.
//
// A dictionary key such as "{n} 个片段" carries one Arabic value, and one value
// cannot be right for every count: Arabic has a dual and separate few/many
// forms, so "3 مقطع" and "11 مقطع" are both wrong. Components that print a count
// call tCount(key, count) instead of t(key, { n: count }); Arabic takes the form
// for the count's category, and every other locale keeps the dictionary string.
import { getLocale, t } from './locale';
import { formFor, pluralCategory, type PluralForms } from './plural';
import { AR_COUNTED } from './dict/ar/counted';

/** Categories whose Arabic wording reads with the number in front of the noun. */
const PREFIXED = new Set<string>(['few', 'many', 'other']);

function fill(form: string, count: number, category: string): string {
  const filled = form.split('{n}').join(String(count)).split('{count}').join(String(count));
  if (filled !== form) return filled;
  return PREFIXED.has(category) ? `${count} ${form}` : form;
}

/** The counted phrase for `count` in `locale`. */
export function countPhrase(count: number, forms: PluralForms, locale = getLocale()): string {
  const category = pluralCategory(count, locale);
  return fill(formFor(forms, category), count, category);
}

/** Keys that have Arabic counted forms. */
export function countedKeys(): string[] {
  return Object.keys(AR_COUNTED);
}

/**
 * A dictionary key with a count. Arabic uses its counted forms when the key has
 * them; every other locale, and any key without forms, falls back to the
 * dictionary string with {n} filled in.
 */
export function tCount(key: string, count: number, params: Record<string, string | number> = {}): string {
  // A counted phrase may also carry other placeholders ({name}, {list}, {size}).
  // They are filled after the count, so a form never has to repeat them.
  const fillRest = (text: string) => text.replace(/\{(\w+)\}/g, (match, name: string) => (
    name in params ? String(params[name]) : match
  ));
  if (getLocale() === 'ar') {
    const forms = AR_COUNTED[key];
    if (forms) return fillRest(countPhrase(count, forms, 'ar'));
  }
  return fillRest(t(key, { n: count, count, ...params }));
}
