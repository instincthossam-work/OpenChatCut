import assert from 'node:assert/strict';
import { platformBatchAssetsPlan } from './platformBatchAssets';
import { buildBatchExportQueue } from './platformBatchExport';
import { buildBatchManifest } from './platformBatchManifest';
import { PLATFORM_PRESETS } from './platformPresets';

// Batch delivery manifest: every file the batch produces, named by the
// same planners as the downloads themselves.

const canvas = { width: 1080, height: 1920 };

// Empty / all-unknown / hostile selection -> null (caller disables).
for (const selected of [[], ['nope', 42, null], undefined, 'tiktok']) {
  assert.equal(
    buildBatchManifest({
      base: 'proj',
      selected: selected as never,
      canvas,
      cueCount: 5,
      durationSeconds: 60,
    }),
    null,
  );
}
assert.equal(buildBatchManifest(null as never), null);

// Dedupe + preset order; filenames match queue/assets planners exactly.
const manifest = buildBatchManifest({
  base: 'proj',
  selected: ['youtube', 'tiktok', 'youtube', 'bogus'],
  canvas,
  cueCount: 3,
  durationSeconds: 60,
});
assert.ok(manifest);
assert.deepEqual(manifest.presetIds, ['tiktok', 'youtube']);
assert.equal(manifest.filename, 'proj-manifest.txt');
assert.equal(manifest.fileCount, 2 + 2 + 2 + 1, 'videos+covers+SRTs+pack');
assert.ok(manifest.content.startsWith('\uFEFF'), 'single BOM for Notepad');
assert.equal(manifest.content.indexOf('\uFEFF', 1), -1, 'no second BOM');
for (const item of buildBatchExportQueue('proj', ['tiktok', 'youtube'])) {
  assert.ok(manifest.content.includes(item.filename), `lists ${item.filename}`);
}
const assets = platformBatchAssetsPlan({
  base: 'proj', selected: ['tiktok', 'youtube'], canvas, cueCount: 3,
});
for (const entry of [...assets.covers, ...assets.subtitles]) {
  assert.ok(
    manifest.content.includes(entry.plan.filename),
    `lists ${entry.plan.filename}`,
  );
}
assert.ok(manifest.content.includes('proj-publish-all.txt'));
assert.ok(manifest.content.includes('TikTok (9:16 · 1080×1920)'));
assert.ok(manifest.content.includes('YouTube (16:9 · 1920×1080)'));
// tiktok 10 Mbps x 60 s = 75.0 MB; youtube 16 Mbps x 60 s = 120.0 MB.
assert.ok(manifest.content.includes('proj-tiktok.mp4 (~75.0 MB)'));
assert.ok(manifest.content.includes('proj-youtube.mp4 (~120.0 MB)'));
assert.ok(manifest.content.includes('~195.0 MB'), 'total estimate');

// No captions -> no SRT lines, file count drops accordingly.
const noSubs = buildBatchManifest({
  base: 'proj', selected: ['tiktok'], canvas, cueCount: 0, durationSeconds: 60,
});
assert.ok(noSubs);
assert.equal(noSubs.fileCount, 1 + 1 + 0 + 1);
assert.ok(!noSubs.content.includes('.srt'));

// Zero/unknown duration -> no size promises at all.
for (const durationSeconds of [0, -5, Number.NaN, '60', undefined]) {
  const noSize = buildBatchManifest({
    base: 'proj', selected: ['tiktok'], canvas, cueCount: 3, durationSeconds,
  });
  assert.ok(noSize);
  assert.ok(!noSize.content.includes('~'), `no estimate for ${String(durationSeconds)}`);
}

// Base already carrying a platform suffix never stacks.
const stacked = buildBatchManifest({
  base: 'proj-tiktok', selected: ['youtube'], canvas, cueCount: 0, durationSeconds: 0,
});
assert.ok(stacked);
assert.equal(stacked.filename, 'proj-manifest.txt');
assert.ok(stacked.content.includes('proj-youtube.mp4'));
assert.ok(!stacked.content.includes('tiktok-youtube'));

// All 15 platforms: unique video filenames, full checklist.
const all = buildBatchManifest({
  base: 'proj',
  selected: PLATFORM_PRESETS.map((preset) => preset.id),
  canvas,
  cueCount: 1,
  durationSeconds: 60,
});
assert.ok(all);
assert.equal(all.presetIds.length, 15);
assert.equal(all.fileCount, 15 + 15 + 15 + 1);
const videoNames = buildBatchExportQueue('proj', all.presetIds)
  .map((item) => item.filename);
assert.equal(new Set(videoNames).size, 15, 'unique video names');
for (const name of videoNames) {
  assert.ok(all.content.includes(name), `lists ${name}`);
}

console.log('platformBatchManifest.verify: OK');
