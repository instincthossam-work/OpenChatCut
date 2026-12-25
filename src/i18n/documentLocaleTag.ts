// The BCP47 tag of the active UI language. i18n/locale.ts writes it to
// <html lang> on every switch (zh-CN / en / it / ru / ar), so formatting code
// can follow the interface language without importing the locale module (and
// without a second copy of the tag map). Undefined outside a browser, which
// makes callers fall back to the runtime default.
export function documentLocaleTag(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const tag = document.documentElement?.lang;
  return tag ? tag : undefined;
}
