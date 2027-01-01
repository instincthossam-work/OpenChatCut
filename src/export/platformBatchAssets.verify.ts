import assert from 'node:assert/strict';
import { platformBatchAssetsPlan } from './platformBatchAssets';
import { platformCoverPlan } from './platformCover';
import { PLATFORM_PRESETS } from './platformPresets';
import { platformSubtitlesPlan } from './platformSubtitles';

// Batch cover + SRT plans: one plan per ticked platform, named and
// sized exactly like that platform's single download.

const canvas = { width: 1080, height: 1920 };

// Empty / all-unknown selection -> empty plans (caller disables buttons).
for (const selected of [[], ['nope', 42, null]]) {
  const empty = platformBatchAssetsPlan({ base: 'proj', selected, canvas, cueCount: 5 });
  assert.deepEqual(empty.presetIds, []);
  assert.deepEqual(empty.covers, []);
  assert.deepEqual(empty.subtitles, []);
}

// Dedupe + PLATFORM_PRESETS order regardless of input order.
const plan = platformBatchAssetsPlan({
  base: 'proj',
  selected: ['youtube', 'tiktok', 'youtube', 'bogus', 'facebook-feed', 'tiktok'],
  canvas,
  cueCount: 3,
});
assert.deepEqual(plan.presetIds, ['tiktok', 'facebook-feed', 'youtube'], 'deduped, preset order');
assert.deepEqual(
  plan.covers.map((entry) => entry.presetId),
  plan.presetIds,
  'one cover per platform, same order',
);
assert.deepEqual(
  plan.subtitles.map((entry) => entry.presetId),
  plan.presetIds,
  'one SRT per platform, same order',
);

// Filenames and sizes match the single-platform plans exactly.
for (const entry of plan.covers) {
  assert.deepEqual(
    entry.plan,
    platformCoverPlan('proj', entry.presetId, canvas),
    `cover plan identical to single for ${entry.presetId}`,
  );
}
for (const entry of plan.subtitles) {
  assert.deepEqual(
    entry.plan,
    platformSubtitlesPlan('proj', entry.presetId, 3),
    `SRT plan identical to single for ${entry.presetId}`,
  );
}
assert.deepEqual(
  plan.covers.map((entry) => entry.plan.filename),
  ['proj-tiktok-cover.jpg', 'proj-facebook-feed-cover.jpg', 'proj-youtube-cover.jpg'],
);
assert.deepEqual(
  plan.subtitles.map((entry) => entry.plan.filename),
  ['proj-tiktok.srt', 'proj-facebook-feed.srt', 'proj-youtube.srt'],
);

// Cover sizes come from each preset, not the canvas.
assert.deepEqual(
  plan.covers.map((entry) => [entry.plan.width, entry.plan.height]),
  [[1080, 1920], [1080, 1350], [1920, 1080]],
  'tiktok 9:16, facebook-feed 4:5, youtube 16:9',
);

// No cues -> no subtitle plans, covers still planned. Hostile cue
// counts sanitize to 0 the same way platformSubtitlesPlan does.
for (const cueCount of [0, -2, Number.NaN, 'many', undefined]) {
  const noSubs = platformBatchAssetsPlan({
    base: 'proj', selected: ['tiktok', 'youtube'], canvas, cueCount,
  });
  assert.equal(noSubs.covers.length, 2, 'covers planned without subtitles');
  assert.deepEqual(noSubs.subtitles, [], `no SRT plans for cueCount=${String(cueCount)}`);
}
const fractional = platformBatchAssetsPlan({
  base: 'proj', selected: ['tiktok'], canvas, cueCount: 2.9,
});
assert.equal(fractional.subtitles[0]?.plan.cueCount, 2, 'cue count floored like single plan');

// A base already carrying a platform suffix never stacks.
const stacked = platformBatchAssetsPlan({
  base: 'proj-tiktok', selected: ['youtube'], canvas, cueCount: 1,
});
assert.equal(stacked.covers[0]?.plan.filename, 'proj-youtube-cover.jpg', 'cover name healed');
assert.equal(stacked.subtitles[0]?.plan.filename, 'proj-youtube.srt', 'SRT name healed');
const doubleStacked = platformBatchAssetsPlan({
  base: 'proj-tiktok-youtube', selected: ['tiktok'], canvas, cueCount: 1,
});
assert.equal(doubleStacked.covers[0]?.plan.filename, 'proj-tiktok-cover.jpg', 'already-stacked base heals');
assert.equal(doubleStacked.subtitles[0]?.plan.filename, 'proj-tiktok.srt', 'already-stacked SRT heals');

// All 15 platforms ticked (reverse order) -> 15 unique covers and SRTs
// in preset order.
const all = platformBatchAssetsPlan({
  base: 'proj',
  selected: [...PLATFORM_PRESETS].reverse().map((preset) => preset.id),
  canvas,
  cueCount: 1,
});
assert.deepEqual(all.presetIds, PLATFORM_PRESETS.map((preset) => preset.id));
assert.equal(all.covers.length, 15);
assert.equal(all.subtitles.length, 15);
assert.equal(new Set(all.covers.map((entry) => entry.plan.filename)).size, 15, 'cover names unique');
assert.equal(new Set(all.subtitles.map((entry) => entry.plan.filename)).size, 15, 'SRT names unique');

console.log('platformBatchAssets.verify OK (empty/unknown empty/dedupe+order/plans identical to single/cover sizes per preset/SRT only with cues/no filename stacking/all 15 unique)');
