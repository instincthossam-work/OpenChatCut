import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLATFORM_PRESETS } from './platformPresets';
import { centerCropRect, clampCoverFrame, platformCoverPlan } from './platformCover';

// Every preset fixes the cover size to its delivery size and names the
// file '<base>-<presetId>-cover.jpg', next to the video export.
for (const preset of PLATFORM_PRESETS) {
  const plan = platformCoverPlan('my-short', preset.id, { width: 1920, height: 1080 });
  assert.equal(plan.width, preset.width, `${preset.id} cover width`);
  assert.equal(plan.height, preset.height, `${preset.id} cover height`);
  assert.equal(plan.filename, `my-short-${preset.id}-cover.jpg`, `${preset.id} cover name`);
  assert.equal(plan.presetId, preset.id);
}
assert.deepEqual(
  platformCoverPlan('my-short', 'tiktok', { width: 1920, height: 1080 }),
  { width: 1080, height: 1920, filename: 'my-short-tiktok-cover.jpg', presetId: 'tiktok' },
);

// Generic / custom / unknown selections keep the canvas size and the
// plain '<base>-cover.jpg' name.
for (const selection of ['generic', 'custom', 'not-a-platform', '', undefined, null, 42]) {
  assert.deepEqual(
    platformCoverPlan('my-short', selection, { width: 1080, height: 1350 }),
    { width: 1080, height: 1350, filename: 'my-short-cover.jpg', presetId: null },
    `${String(selection)} cover stays canvas-sized`,
  );
}

// Re-exporting never stacks suffixes: the cover name follows the same
// replace-not-stack rule as the video base.
assert.equal(
  platformCoverPlan('my-short-tiktok', 'tiktok', { width: 1080, height: 1920 }).filename,
  'my-short-tiktok-cover.jpg',
);
assert.equal(
  platformCoverPlan('my-short-youtube-shorts', 'youtube', { width: 1080, height: 1920 }).filename,
  'my-short-youtube-cover.jpg',
);
// Unicode project names keep their stem intact.
assert.equal(
  platformCoverPlan('فيديو-قصير', 'tiktok', { width: 1080, height: 1920 }).filename,
  'فيديو-قصير-tiktok-cover.jpg',
);
// A broken canvas size falls back instead of producing a 0px cover.
assert.deepEqual(
  platformCoverPlan('my-short', 'generic', { width: 0, height: Number.NaN }),
  { width: 1920, height: 1080, filename: 'my-short-cover.jpg', presetId: null },
);

// Center crop: wider source trims left/right symmetrically, taller
// source trims top/bottom, same aspect keeps the full frame.
assert.deepEqual(centerCropRect(1920, 1080, 1080, 1920),
  { x: 656, y: 0, width: 608, height: 1080 }, '16:9 into 9:16 crops sides');
assert.deepEqual(centerCropRect(1080, 1920, 1920, 1080),
  { x: 0, y: 656, width: 1080, height: 608 }, '9:16 into 16:9 crops top/bottom');
assert.deepEqual(centerCropRect(1080, 1920, 1080, 1920),
  { x: 0, y: 0, width: 1080, height: 1920 }, 'same aspect is the full frame');
assert.deepEqual(centerCropRect(1080, 1080, 1080, 1350),
  { x: 108, y: 0, width: 864, height: 1080 }, 'square into 4:5 crops sides');

// The requested preview frame clamps into the timeline.
assert.equal(clampCoverFrame(0, 300), 0);
assert.equal(clampCoverFrame(150, 300), 150);
assert.equal(clampCoverFrame(300, 300), 299, 'past the end lands on the last frame');
assert.equal(clampCoverFrame(-5, 300), 0);
assert.equal(clampCoverFrame(Number.NaN, 300), 0);
assert.equal(clampCoverFrame(10, 0), 0, 'empty timeline still yields frame 0');

// Wiring guard: the video tab actually offers the cover download through
// the existing /render-still route (no second render path), and the
// current preview frame reaches the dialog from the editor controller.
const tabs = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
for (const token of [
  'platformCoverPlan(base, presetId, canvas)',
  'downloadPlatformCover({',
  "t('下载封面图')",
  'frame: getPlayhead?.() ?? 0',
]) {
  assert.ok(tabs.includes(token), `ExportDialogTabs wires ${token}`);
}
const download = readFileSync(new URL('./platformCoverDownload.ts', import.meta.url), 'utf8');
for (const token of [
  "fetch('/render-still'",
  'prepareBrowserRenderSnapshots',
  'centerCropRect(',
  'downloadBlob(blob, plan.filename)',
]) {
  assert.ok(download.includes(token), `platformCoverDownload wires ${token}`);
}
const controller = readFileSync(
  new URL('../editor/useEditorController.tsx', import.meta.url), 'utf8',
);
assert.ok(controller.includes('onClose: () => setExportOpen(false), getPlayhead'),
  'editor controller passes the live playhead into the export dialog');

console.log(`platformCover.verify OK (${PLATFORM_PRESETS.length} presets cover size/name, generic canvas, center crop)`);
