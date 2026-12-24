import assert from 'node:assert/strict';
import { FAL_MODELS } from './fal-models';
import {
  CINEMA_PRESETS, LIP_SYNC_STATUS, MARKETING_PRESETS, STUDIO_CATALOG,
  applyCinemaPresets, applyMarketingPresets, badgeFor,
  defaultStudioEntry, studioEntries,
} from './studio-catalog';

// Catalog unifies existing providers incl. every Fal model.
assert.ok(STUDIO_CATALOG.length >= FAL_MODELS.length + 10);
for (const m of FAL_MODELS) assert.ok(STUDIO_CATALOG.some((e) => e.falModel === m.id), m.id);
assert.equal(new Set(STUDIO_CATALOG.map((e) => e.id)).size, STUDIO_CATALOG.length, 'unique ids');

// Paid off by default; subscription/free on.
for (const e of STUDIO_CATALOG) assert.equal(e.enabledByDefault, e.source !== 'paid', e.id);
assert.ok(studioEntries().every((e) => e.source !== 'paid'));
assert.ok(studioEntries({ paidEnabled: true }).length > studioEntries().length);

// Defaults prefer subscription, then free, never paid while disabled.
assert.equal(defaultStudioEntry('image')?.id, 'agy-image');
assert.equal(defaultStudioEntry('voice')?.id, 'edge-tts');
assert.equal(defaultStudioEntry('video')?.id, 'motion-local', 'free local motion video is the default video route');
assert.ok(defaultStudioEntry('video', true));

// Badges.
assert.equal(badgeFor(STUDIO_CATALOG[0]).source, 'subscription');
assert.ok(STUDIO_CATALOG.every((e) => badgeFor(e).labelKey.length > 0));

// Cinema presets: Arabic labels + prompt composition.
assert.ok(CINEMA_PRESETS.length >= 10);
assert.ok(CINEMA_PRESETS.every((p) => /[\u0600-\u06FF]/.test(p.labelAr) && p.promptSuffix.length > 0));
assert.equal(applyCinemaPresets('رجل في القاهرة', []), 'رجل في القاهرة');
const composed = applyCinemaPresets('رجل في القاهرة.', ['lens-85', 'light-golden', 'nope']);
assert.ok(composed.startsWith('رجل في القاهرة. ') && composed.includes('85mm') && composed.includes('golden hour'));

// Music: existing paid providers unified, still off by default (no spend).
assert.equal(defaultStudioEntry('music'), undefined, 'no free music route yet');
assert.deepEqual(
  studioEntries({ kind: 'music', paidEnabled: true }).map((e) => e.route).sort(),
  ['minimax', 'mureka', 'sonilo']);

// Marketing presets: Arabic labels + composition, ids unique vs cinema.
assert.ok(MARKETING_PRESETS.length >= 10);
assert.ok(MARKETING_PRESETS.every((p) => /[\u0600-\u06FF]/.test(p.labelAr) && p.promptSuffix.length > 0));
const allPresetIds = [...CINEMA_PRESETS, ...MARKETING_PRESETS].map((p) => p.id);
assert.equal(new Set(allPresetIds).size, allPresetIds.length, 'preset ids unique across groups');
const mkt = applyMarketingPresets('إعلان كورس', ['mkt-hook-shock', 'mkt-vertical']);
assert.ok(mkt.includes('scroll-stopping') && mkt.includes('9:16'));

// Lip-sync honestly has no provider (Higgsfield spend stays off).
assert.equal(LIP_SYNC_STATUS, 'no-provider');

console.log('studio-catalog.verify: ok', STUDIO_CATALOG.length, 'entries,', CINEMA_PRESETS.length, 'presets');
