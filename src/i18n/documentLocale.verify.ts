// Dates and name-collation are user-visible text too: they must follow the UI
// language. A hard-coded zh-CN format showed Chinese date order (and a Chinese
// prefix) inside the Arabic UI. This guards the three places that had one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { documentLocaleTag } from './documentLocaleTag';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// 1. No hard-coded zh-CN formatting left in the UI paths that had it.
for (const file of ['../shortcuts/useEditorActions.ts', '../media/mediaPoolFilter.ts']) {
  const src = read(file);
  assert.ok(!src.includes("'zh-CN'"), `${file} must not hard-code the Chinese date/locale tag`);
  assert.ok(src.includes('documentLocaleTag'), `${file} formats with the active UI language`);
}

// 2. The saved-version name prefix is translated, not a Chinese literal.
const actions = read('../shortcuts/useEditorActions.ts');
assert.ok(/t\('版本'\)/.test(actions), 'version name prefix goes through t()');

// 3. A new user caption style name is translated too.
const styleMenu = read('../captions/CaptionStyleMenu.tsx');
assert.ok(/t\('我的样式'\)/.test(styleMenu), 'new caption style name goes through t()');

// 4. The helper reads the tag locale.ts writes on <html lang>, and stays safe
//    when there is no document (pure modules, tests).
const g = globalThis as { document?: unknown };
const saved = g.document;
try {
  g.document = { documentElement: { lang: 'ar' } };
  assert.equal(documentLocaleTag(), 'ar', 'Arabic UI tag is read back');
  g.document = { documentElement: { lang: 'zh-CN' } };
  assert.equal(documentLocaleTag(), 'zh-CN');
  delete g.document;
  assert.equal(documentLocaleTag(), undefined, 'no document → runtime default');
} finally {
  if (saved !== undefined) g.document = saved;
}

console.log('documentLocale.verify: dates and collation follow the UI language, no hard-coded zh-CN');
