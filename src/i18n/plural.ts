// Arabic counts in six categories, not two. «{n} مشهد مختار» is right for 11 and
// 100 but wrong for 1, 2, 3 and 11-99, where Arabic uses a different noun form
// (مشهد / مشهدان / مشاهد / مشهدًا). English needs two forms, Italian and Russian
// their own — Intl.PluralRules already knows the rules, so this layer only has
// to carry the wording and pick by category.
//
// A counted string opts in by adding an entry here, keyed by the same Chinese
// original the dictionary uses. Locales without an entry keep the plain
// dictionary value, so nothing breaks while a translation is missing.
import type { Locale } from './locale';

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/** The categories a locale actually uses; `other` is required, the rest optional. */
export type PluralForms = Partial<Record<PluralCategory, string>> & { other: string };

const rules = new Map<Locale, Intl.PluralRules>();

function rulesFor(locale: Locale): Intl.PluralRules {
  let rule = rules.get(locale);
  if (!rule) {
    rule = new Intl.PluralRules(locale);
    rules.set(locale, rule);
  }
  return rule;
}

/** Which of Arabic's six categories a count falls in (one/two/few/many/other/zero). */
export function pluralCategory(locale: Locale, count: number): PluralCategory {
  return rulesFor(locale).select(count) as PluralCategory;
}

/** The wording for this count, falling back to `other` when a form is missing. */
export function pickPluralForm(forms: PluralForms, locale: Locale, count: number): string {
  return forms[pluralCategory(locale, count)] ?? forms.other;
}

/** Forms per Chinese key, per locale. Add an entry to make a counted string plural-aware. */
const FORMS: Record<string, Partial<Record<Locale, PluralForms>>> = {
  // Studio: how many scenes the motion video will use.
  '已选 {n} 个场景': {
    ar: {
      zero: 'لا مشاهد مختارة',
      one: 'مشهد واحد مختار',
      two: 'مشهدان مختاران',
      few: '{n} مشاهد مختارة',
      many: '{n} مشهدًا مختارًا',
      other: '{n} مشهد مختار',
    },
    en: { one: '1 scene selected', other: '{n} scenes selected' },
  },
  // Studio: rough total length of the assembled video.
  '总长约 {n} 秒': {
    ar: {
      zero: 'الطول الكلي نحو صفر ثانية',
      one: 'الطول الكلي ثانية واحدة تقريبًا',
      two: 'الطول الكلي ثانيتان تقريبًا',
      few: 'الطول الكلي نحو {n} ثوانٍ',
      many: 'الطول الكلي نحو {n} ثانية',
      other: 'الطول الكلي نحو {n} ثانية',
    },
    en: { one: 'Total length about 1 second', other: 'Total length about {n} seconds' },
  },
  // Media pool: how many assets were relinked by filename.
  '已从文件夹按文件名重链 {n} 个素材': {
    ar: {
      zero: 'لم تُعَد ربط أي مادة من المجلد',
      one: 'أُعيد ربط مادة واحدة من المجلد بالاسم',
      two: 'أُعيد ربط مادتين من المجلد بالاسم',
      few: 'أُعيد ربط {n} مواد من المجلد بالاسم',
      many: 'أُعيد ربط {n} مادة من المجلد بالاسم',
      other: 'أُعيد ربط {n} مادة من المجلد بالاسم',
    },
    en: { one: 'Relinked 1 asset from the folder by filename', other: 'Relinked {n} assets from the folder by filename' },
  },
};

/** Forms for this key and locale, or undefined when the string is not counted. */
export function pluralFormsFor(key: string, locale: Locale): PluralForms | undefined {
  return FORMS[key]?.[locale];
}

/** Keys that have plural forms — the verify uses it to keep the table honest. */
export function pluralKeys(): string[] {
  return Object.keys(FORMS);
}
