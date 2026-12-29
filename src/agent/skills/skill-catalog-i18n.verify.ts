// Built-in skill names/summaries are catalog data rendered through t() /
// localizedCatalogText: every entry must exist in EN and AR, or the Arabic
// UI shows the raw Chinese summary (and an English name).
import assert from 'node:assert/strict';
import { CREATIVE_SKILL_METADATA } from './skills-catalog';
import { EN } from '../../i18n/dict/en';
import { AR } from '../../i18n/dict/ar';

assert.ok(CREATIVE_SKILL_METADATA.length > 0, 'catalog metadata is present');
for (const skill of CREATIVE_SKILL_METADATA) {
  for (const key of [skill.nameZh, skill.summary]) {
    assert.ok(EN[key]?.trim(), `EN missing skill catalog entry: ${key}`);
    assert.ok(AR[key]?.trim(), `AR missing skill catalog entry: ${key}`);
    assert.notEqual(AR[key], key, `AR skill catalog entry is untranslated: ${key}`);
  }
  assert.equal(EN[skill.nameZh], skill.name, `EN skill name matches catalog name for ${skill.slug}`);
}

console.log(`skill-catalog-i18n.verify: ${CREATIVE_SKILL_METADATA.length} built-in skills have EN+AR names and summaries`);
