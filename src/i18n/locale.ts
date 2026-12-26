// Language status + t(): The original Chinese text is the key (no additional key namespace is created),
// if the active-language dictionary cannot be found, it will fall back to Chinese.
// Never go blank. Switch persistence localStorage('cc.locale'), subscription rerendering (useSyncExternalStore).
// Rules: Use useT() (subscription switching) in React components; pure helper modules can directly import { t }
//  — As long as the component that renders its output calls useT(), it will be recalculated when switching languages.
// LLM interface (systemPrompt/tool ​​description/skill content) and persistent dynamic history tags do not enter i18n.
// Default language: the saved choice wins; otherwise the system language (zh/ru), and English for everything else.
import { pickPluralForm, pluralFormsFor } from './plural';
import { useSyncExternalStore } from 'react';
import { ensureLocaleDict, localeDictReady, localeDicts } from './dictRegistry';

export { ensureLocaleDict } from './dictRegistry';

export type Locale = 'zh' | 'en' | 'it' | 'ru' | 'ar';

export const ALL_LOCALES: readonly Locale[] = ['ar', 'zh', 'en', 'it', 'ru'];

/** Right-to-left locales: the whole UI mirrors via document.dir. */
export const RTL_LOCALES: ReadonlySet<Locale> = new Set(['ar']);

export function localeDirection(locale: Locale): 'rtl' | 'ltr' {
  return RTL_LOCALES.has(locale) ? 'rtl' : 'ltr';
}

const STORAGE_KEY = 'cc.locale';
const DOCUMENT_LANG: Record<Locale, string> = {
  zh: 'zh-CN',
  en: 'en',
  it: 'it',
  ru: 'ru',
  ar: 'ar',
};

function systemLocale(): Locale {
  try {
    const tag = String(navigator.language ?? '').toLowerCase();
    if (tag.startsWith('zh')) return 'zh';
    if (tag.startsWith('it')) return 'it';
    if (tag.startsWith('ru')) return 'ru';
    if (tag.startsWith('ar')) return 'ar';
    return 'en';
  } catch {
    return 'en';
  }
}

function readInitial(): Locale {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'zh' || stored === 'en' || stored === 'it' || stored === 'ru' || stored === 'ar') return stored;
  } catch {
    // Private mode / storage disabled → system language below.
  }
  return systemLocale();
}

let current: Locale = readInitial();
if (typeof document !== 'undefined') {
  document.documentElement.lang = DOCUMENT_LANG[current];
  document.documentElement.dir = localeDirection(current);
}
const subscribers = new Set<() => void>();

export function getLocale(): Locale {
  return current;
}

/** Subscribe to locale switches; returns the unsubscribe function. */
export function subscribeLocale(onChange: () => void): () => void {
  subscribers.add(onChange);
  return () => { subscribers.delete(onChange); };
}

export function localeLanguageName(locale: Locale): 'Chinese' | 'English' | 'Italian' | 'Russian' | 'Arabic' {
  if (locale === 'zh') return 'Chinese';
  if (locale === 'it') return 'Italian';
  if (locale === 'ru') return 'Russian';
  if (locale === 'ar') return 'Arabic';
  return 'English';
}

export function localizedCatalogText(
  english: string,
  chinese: string,
  locale: Locale = current,
): string {
  return locale === 'zh' ? chinese : english;
}

function notifySubscribers(): void {
  subscribers.forEach((notify) => notify());
}

export function setLocale(next: Locale): void {
  if (next === current) return;
  const alreadyLoaded = localeDictReady(next);
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch { /* If the private mode cannot be saved, it will only affect this session */ }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = DOCUMENT_LANG[next];
    document.documentElement.dir = localeDirection(next);
  }
  // Switch the UI now — an unloaded dictionary renders the Chinese original
  // rather than nothing — then re-render once the dictionary lands. In practice
  // prefetchLocaleDicts() has already loaded it and no second pass happens.
  notifySubscribers();
  if (!alreadyLoaded) void ensureLocaleDict(next).then(notifySubscribers);
}

/**
 * Warm the dictionaries the user has not selected, so switching language is
 * instant. Call after the first paint — never before, it competes with it.
 */
export function prefetchLocaleDicts(): void {
  for (const locale of ALL_LOCALES) {
    if (locale !== current) void ensureLocaleDict(locale);
  }
}

/** t('Selected {n}', { n: 3 }) - The Chinese original text is the key; the placeholder {name} has the same name in both languages. */
export function t(zh: string, params?: Record<string, string | number>): string {
  const { ui, uiFallback } = localeDicts(current);
  // A counted string may carry per-category wording (Arabic has six). Only a
  // numeric `n` selects one; without it the plain dictionary value is used, so
  // every existing call site keeps working.
  const count = params?.n;
  // Only once the locale's dictionary is in memory: until then every lookup
  // falls back to the Chinese original, and a counted string must not jump to
  // another language on its own (tests and the first paint before the fetch
  // lands both see the Chinese key).
  const forms = typeof count === 'number' && localeDictReady(current) ? pluralFormsFor(zh, current) : undefined;
  const raw = forms && typeof count === 'number' ? pickPluralForm(forms, current, count) : (ui[zh] ?? uiFallback[zh] ?? zh);
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (match, key: string) => (key in params ? String(params[key]) : match));
}

/** Two-way data localization: **data** names (template names, etc.) are displayed according to the current language in the table lookup. If not found, they are returned as they are.
 * English key data (211 built-in items) zh state walking ZH_DATA; Chinese key data (self-made package) en state walking EN_DATA.
 * It is only used for display and does not change the data itself (the name is also a reference key). */
export function tData(text: string): string {
  const { data, dataFallback } = localeDicts(current);
  return data[text] ?? dataFallback[text] ?? text;
}

/** Get t in the component: subscribe to language switching, trigger rerendering of this component when switching. */
export function useT(): typeof t {
  useSyncExternalStore(
    (onChange) => {
      subscribers.add(onChange);
      return () => subscribers.delete(onChange);
    },
    () => current,
    () => current,
  );
  return t;
}
