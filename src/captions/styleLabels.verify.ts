// The caption style picker prints t(style.labelZh) and nothing else, so a
// preset whose labelZh has no Arabic entry silently shows the Chinese original
// inside the Arabic UI. The same holds for the hint, which the picker and the
// controls surface as a tooltip. This asserts every preset is readable in both
// languages, so adding a style without translating it fails here instead of
// shipping.
import assert from 'node:assert/strict';
import { CAPTION_STYLES } from './styles';
import { AR } from '../i18n/dict/ar';
import { EN } from '../i18n/dict/en';

const CJK = /[\u4e00-\u9fff]/;
const resolve = (dict: Record<string, string>, key: string) => dict[key] ?? key;

const ids = new Set<string>();
for (const style of CAPTION_STYLES) {
  assert.ok(!ids.has(style.id), `duplicate caption style id: ${style.id}`);
  ids.add(style.id);

  for (const [field, key] of [['label', style.labelZh], ['hint', style.hint]] as const) {
    assert.ok(key.trim().length > 0, `${style.id}: empty ${field}`);
    for (const [name, dict] of [['ar', AR], ['en', EN]] as const) {
      const text = resolve(dict as Record<string, string>, key);
      assert.ok(!CJK.test(text), `${style.id}: ${field} has no ${name} translation (${key} -> ${text})`);
      assert.ok(text.trim().length > 0, `${style.id}: ${field} resolves to an empty ${name} string`);
    }
  }
}

console.log(`styleLabels.verify: ${CAPTION_STYLES.length} caption styles read in Arabic and English, no untranslated label or hint`);
