import assert from 'node:assert/strict';
import { CAPTION_TRANSLATE_LANG_NAMES, CAPTION_TRANSLATE_TARGETS } from './translateLangs';

// Arabic-first: translating into Arabic must be offered, and first.
assert.equal(CAPTION_TRANSLATE_TARGETS[0]?.id, 'العربية', 'Arabic is the first bilingual target');
assert.equal(CAPTION_TRANSLATE_LANG_NAMES[0], 'العربية', 'Arabic is the first style-menu target');
assert.equal(new Set(CAPTION_TRANSLATE_TARGETS.map((l) => l.id)).size, CAPTION_TRANSLATE_TARGETS.length, 'target ids are unique');
assert.equal(new Set(CAPTION_TRANSLATE_LANG_NAMES).size, CAPTION_TRANSLATE_LANG_NAMES.length, 'lang names are unique');
for (const target of CAPTION_TRANSLATE_TARGETS) {
  assert.ok(CAPTION_TRANSLATE_LANG_NAMES.includes(target.id), `${target.id} is offered in both menus`);
  assert.ok(target.label.length > 0, `${target.id} has a localized label key`);
}
console.log('translateLangs.verify: ok');
