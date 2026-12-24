// Counted nouns. Arabic has six plural categories and a dual, so "{n} مقطع"
// is wrong for every count except one: two needs the dual, three to ten the
// plural, eleven and up the singular accusative. Components that print a count
// pass the forms they want and this picks the right one for the active locale;
// locales with fewer categories fall back to `other`.
import { getLocale, type Locale } from './locale';

export interface PluralForms {
  readonly zero?: string;
  readonly one: string;
  readonly two?: string;
  readonly few?: string;
  readonly many?: string;
  readonly other: string;
}

const cache = new Map<Locale, Intl.PluralRules>();

function rulesFor(locale: Locale): Intl.PluralRules {
  let rules = cache.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(locale);
    cache.set(locale, rules);
  }
  return rules;
}

/** The form for `count` in `locale` (defaults to the active UI locale). */
/** The declared form for a category, falling back to `other`. */
export function formFor(forms: PluralForms, category: string): string {
  if (category === 'zero') return forms.zero ?? forms.other;
  if (category === 'one') return forms.one;
  if (category === 'two') return forms.two ?? forms.other;
  if (category === 'few') return forms.few ?? forms.other;
  if (category === 'many') return forms.many ?? forms.other;
  return forms.other;
}

export function plural(count: number, forms: PluralForms, locale: Locale = getLocale()): string {
  return formFor(forms, rulesFor(locale).select(count));
}

/** The form for `count` with the number itself in front: "3 مقاطع". */
export function countOf(count: number, forms: PluralForms, locale: Locale = getLocale()): string {
  return `${count} ${plural(count, forms, locale)}`;
}

/** The CLDR category for `count` in `locale` (zero, one, two, few, many, other). */
export function pluralCategory(count: number, locale: Locale = getLocale()): ReturnType<Intl.PluralRules['select']> {
  return rulesFor(locale).select(count);
}
