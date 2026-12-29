// Local model catalogs shown in Settings (model packs + ASR rows) carry
// Chinese label/description/capability/size/language strings that render
// through t() — every one must exist in EN + AR or the Arabic UI shows raw
// Chinese (the visual-semantics pack and the ASR size/language rows did).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODEL_PACKS } from '../../../shared/model-packs/catalog';
import { ASR_MODELS } from '../../../shared/asr-models';
import { EN } from '../../i18n/dict/en';
import { AR } from '../../i18n/dict/ar';

const CJK = /[\u3400-\u9fff]/;
const keys = new Set<string>();
for (const pack of MODEL_PACKS) {
  keys.add(pack.label);
  keys.add(pack.description);
  for (const capability of pack.capabilities) keys.add(capability);
}
for (const model of ASR_MODELS) {
  keys.add(model.sizeLabel);
  keys.add(model.language);
}

for (const key of keys) {
  assert.ok(key in EN, `local model catalog missing EN translation: ${key}`);
  assert.ok(key in AR, `local model catalog missing AR translation: ${key}`);
  assert.ok(EN[key]!.trim().length > 0 && !CJK.test(EN[key]!), `EN not clean for: ${key}`);
  assert.ok(AR[key]!.trim().length > 0 && !CJK.test(AR[key]!), `AR not clean for: ${key}`);
}

// The ASR rows come from the server catalog, so the pane must localize the
// language/size strings at render time instead of printing them raw.
const pane = readFileSync(new URL('./LocalAsrPane.tsx', import.meta.url), 'utf8');
assert.ok(pane.includes('{t(m.language)}'), 'LocalAsrPane must render t(m.language)');
assert.ok(pane.includes('${t(m.sizeLabel)}'), 'LocalAsrPane must render t(m.sizeLabel)');

console.log(`localModelCatalog.verify ok: ${keys.size} catalog strings translated EN+AR (${MODEL_PACKS.length} packs, ${ASR_MODELS.length} ASR models)`);
