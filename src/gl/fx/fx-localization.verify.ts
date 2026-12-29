// Every builtin fx/LUT name, description and parameter label is rendered
// through t() (inspector, library, timeline badges), keyed by its Chinese
// original. A catalog entry added without dictionary entries shows raw
// Chinese in every non-Chinese UI — this locks EN + AR coverage for the
// whole catalog so new effects cannot silently regress that.
import assert from 'node:assert/strict';
import { ALL_FX } from './effects';
import { EN } from '../../i18n/dict/en';
import { AR } from '../../i18n/dict/ar';

let checked = 0;
for (const def of Object.values(ALL_FX)) {
  const strings = [def.name, def.desc, ...def.props.map((p) => p.label)];
  for (const s of strings) {
    if (!s) continue;
    checked += 1;
    assert.ok(s in EN, `fx string missing EN translation: ${def.id} "${s}"`);
    assert.ok(s in AR, `fx string missing AR translation: ${def.id} "${s}"`);
    assert.ok(EN[s]!.trim().length > 0, `fx EN translation empty: ${def.id} "${s}"`);
    assert.ok(AR[s]!.trim().length > 0, `fx AR translation empty: ${def.id} "${s}"`);
  }
}
console.log(`fx-localization.verify: ${checked} fx/LUT strings translated in EN and AR`);
