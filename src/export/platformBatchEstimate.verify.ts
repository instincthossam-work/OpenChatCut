import assert from 'node:assert/strict';
import {
  batchEstimateSizeLabels,
  estimatePlatformBatchSize,
  formatEstimatedBytes,
} from './platformBatchEstimate';
import { PLATFORM_PRESETS } from './platformPresets';

// Batch export size estimate: preset video bitrate x duration, per
// ticked platform and in total. Audio/container excluded (floor).

// Empty / all-unknown selection -> no platforms, total 0.
for (const selected of [[], ['nope', 42, null]]) {
  const empty = estimatePlatformBatchSize({ selected, durationSeconds: 60 });
  assert.deepEqual(empty.platforms, []);
  assert.equal(empty.totalBytes, 0);
  assert.equal(empty.durationSeconds, 60);
}

// Exact byte math: tiktok is 10 Mbps, so 60 s = 10e6 / 8 * 60 bytes.
const tiktok = estimatePlatformBatchSize({ selected: ['tiktok'], durationSeconds: 60 });
assert.deepEqual(tiktok.platforms, [{
  presetId: 'tiktok', label: 'TikTok', bitrateMbps: 10, estimatedBytes: 75_000_000,
}]);
assert.equal(tiktok.totalBytes, 75_000_000);

// Dedupe + PLATFORM_PRESETS order regardless of input order; total is
// the sum of the per-platform estimates (16 + 10 + 12 Mbps at 30 s).
const plan = estimatePlatformBatchSize({
  selected: ['facebook-feed', 'tiktok', 'youtube-shorts', 'tiktok', 'bogus'],
  durationSeconds: 30,
});
assert.deepEqual(
  plan.platforms.map((entry) => entry.presetId),
  ['youtube-shorts', 'tiktok', 'facebook-feed'],
  'deduped, preset order',
);
assert.deepEqual(
  plan.platforms.map((entry) => entry.estimatedBytes),
  [60_000_000, 37_500_000, 45_000_000],
);
assert.equal(plan.totalBytes, 142_500_000, 'total = sum of platforms');
assert.equal(
  plan.totalBytes,
  plan.platforms.reduce((sum, entry) => sum + entry.estimatedBytes, 0),
);

// Fractional durations scale linearly (10 Mbps x 1.5 s).
assert.equal(
  estimatePlatformBatchSize({ selected: ['tiktok'], durationSeconds: 1.5 }).totalBytes,
  1_875_000,
);

// Duration sanitization: 0 / negative / NaN / Infinity / string /
// missing all estimate 0 bytes but keep the platform rows.
for (const durationSeconds of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, '60', undefined, null]) {
  const zero = estimatePlatformBatchSize({ selected: ['tiktok', 'youtube'], durationSeconds });
  assert.equal(zero.durationSeconds, 0, `duration ${String(durationSeconds)} sanitizes to 0`);
  assert.equal(zero.platforms.length, 2, 'platforms still listed');
  assert.deepEqual(zero.platforms.map((entry) => entry.estimatedBytes), [0, 0]);
  assert.equal(zero.totalBytes, 0);
}

// All 15 platforms ticked (reverse order) -> 15 unique rows in preset
// order; bitrates sum to 168 Mbps, so 60 s totals 1.26 GB of video.
const all = estimatePlatformBatchSize({
  selected: [...PLATFORM_PRESETS].reverse().map((preset) => preset.id),
  durationSeconds: 60,
});
assert.deepEqual(
  all.platforms.map((entry) => entry.presetId),
  PLATFORM_PRESETS.map((preset) => preset.id),
);
assert.equal(new Set(all.platforms.map((entry) => entry.presetId)).size, 15, 'preset ids unique');
assert.equal(
  all.platforms.reduce((sum, entry) => sum + entry.bitrateMbps, 0),
  168,
  'preset bitrates sum to 168 Mbps',
);
assert.equal(all.totalBytes, 1_260_000_000);

// Format helper: decimal units, 1 decimal from KB up, hostile input
// is "0 B", and a value that would round to 1000.0 of a unit promotes.
assert.equal(formatEstimatedBytes(0), '0 B');
assert.equal(formatEstimatedBytes(-1), '0 B');
assert.equal(formatEstimatedBytes(Number.NaN), '0 B');
assert.equal(formatEstimatedBytes(Number.POSITIVE_INFINITY), '0 B');
assert.equal(formatEstimatedBytes('75'), '0 B');
assert.equal(formatEstimatedBytes(999), '999 B');
assert.equal(formatEstimatedBytes(1000), '1.0 KB');
assert.equal(formatEstimatedBytes(1024), '1.0 KB');
assert.equal(formatEstimatedBytes(999_960), '1.0 MB', 'promotes instead of 1000.0 KB');
assert.equal(formatEstimatedBytes(1_500_000), '1.5 MB');
assert.equal(formatEstimatedBytes(75_000_000), '75.0 MB');
assert.equal(formatEstimatedBytes(999_999_999), '1.0 GB', 'promotes instead of 1000.0 MB');
assert.equal(formatEstimatedBytes(2_000_000_000), '2.0 GB');
assert.equal(formatEstimatedBytes(all.totalBytes), '1.3 GB');

// Per-platform size labels for the checkbox list: only ticked
// platforms, "~size" text, and none at all without a real duration
// (a "~0 B" label would read as a promise, not "no estimate yet").
const labelEstimate = estimatePlatformBatchSize({
  selected: ['tiktok', 'youtube-shorts'],
  durationSeconds: 60,
});
const labels = batchEstimateSizeLabels(labelEstimate);
assert.equal(labels.size, 2);
assert.equal(labels.get('tiktok'), '~75.0 MB', 'tiktok 10 Mbps x 60 s');
// youtube-shorts is 16 Mbps: 16e6 / 8 * 60 = 120,000,000 bytes.
assert.equal(labels.get('youtube-shorts'), '~120.0 MB');
assert.equal(labels.has('facebook-feed'), false, 'unticked platform gets no label');
assert.equal(
  batchEstimateSizeLabels(estimatePlatformBatchSize({ selected: ['tiktok'], durationSeconds: 0 })).size,
  0,
  'zero duration -> no labels',
);
assert.equal(
  batchEstimateSizeLabels(estimatePlatformBatchSize({ selected: [], durationSeconds: 60 })).size,
  0,
  'empty selection -> no labels',
);
// Hostile estimate shapes degrade to an empty map, never throw.
for (const hostile of [null, undefined, 42, 'x', {}, { durationSeconds: 60 },
  { durationSeconds: 60, platforms: 'nope' },
  { durationSeconds: Number.NaN, platforms: labelEstimate.platforms }]) {
  assert.equal(
    batchEstimateSizeLabels(hostile as never).size,
    0,
    `hostile estimate ${JSON.stringify(hostile)} -> no labels`,
  );
}
// Malformed platform rows are skipped; well-formed neighbours survive.
const mixed = batchEstimateSizeLabels({
  durationSeconds: 60,
  totalBytes: 75_000_000,
  platforms: [
    null,
    { presetId: 42, estimatedBytes: 10 },
    { presetId: 'tiktok', estimatedBytes: Number.NaN },
    { presetId: 'kwai', estimatedBytes: -5 },
    { presetId: 'likee', estimatedBytes: 0 },
    ...labelEstimate.platforms,
  ] as never,
});
assert.deepEqual([...mixed.keys()].sort(), ['tiktok', 'youtube-shorts']);

console.log('platformBatchEstimate.verify OK (empty/unknown zero/dedupe+order/exact byte math/total=sum/duration sanitization/all 15 unique + 168 Mbps total/format boundaries/per-platform size labels)');
