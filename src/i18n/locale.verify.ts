import assert from 'node:assert/strict';

const documentElement = { lang: 'en', dir: 'ltr' };
let persistedLocale = 'it';
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: () => persistedLocale,
    setItem: (_key: string, value: string) => { persistedLocale = value; },
  },
});
Object.defineProperty(globalThis, 'document', {
  configurable: true,
  value: { documentElement },
});

const { getLocale, setLocale, localizedCatalogText } = await import('./locale');
assert.equal(getLocale(), 'it');
assert.equal(persistedLocale, 'it', 'initialization must preserve the saved language');
assert.equal(documentElement.lang, 'it', 'the persisted locale must set the initial document language');
setLocale('zh');
assert.equal(persistedLocale, 'zh');
assert.equal(documentElement.lang, 'zh-CN');
assert.equal(documentElement.dir, 'ltr');
setLocale('ar');
assert.equal(persistedLocale, 'ar');
assert.equal(documentElement.lang, 'ar');
assert.equal(documentElement.dir, 'rtl', 'Arabic must mirror the UI');
setLocale('en');
assert.equal(documentElement.dir, 'ltr', 'leaving Arabic restores LTR');

assert.equal(localizedCatalogText('Skill Creator', '技能创作器', 'zh', 'منشئ المهارات'), '技能创作器');
assert.equal(localizedCatalogText('Skill Creator', '技能创作器', 'ar', 'منشئ المهارات'), 'منشئ المهارات');
assert.equal(localizedCatalogText('Skill Creator', '技能创作器', 'ar', '技能创作器'), 'Skill Creator', 'untranslated Arabic candidate must not surface Chinese');
assert.equal(localizedCatalogText('Skill Creator', '技能创作器', 'it', '技能创作器'), 'Skill Creator');

console.log('locale.verify: persisted and changed locales update the document language');
