import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLATFORM_PRESETS } from '../export/platformPresets';
import {
  CAPTION_BASE_BOTTOM_RATIO,
  isBottomCaptionAnchor,
  liftCaptionsAboveSafeArea,
  requiredCaptionSafeLiftOffsetY,
} from './captionSafeLift';
import type { CaptionsData } from './types';

// Hand-computed lift per platform: safeBottom + 0.02 margin − 0.08 base.
// Pinned on purpose — changing a safeArea fraction, the base, or the margin
// must fail here instead of silently re-deriving itself.
const EXPECTED_OFFSET_Y: Record<string, number> = {
  'youtube-shorts': 0.12, // 0.18 + 0.02 − 0.08
  'instagram-reels': 0.16, // 0.22 + 0.02 − 0.08
  tiktok: 0.14, // 0.20 + 0.02 − 0.08
  'facebook-reels': 0.14, // 0.20 + 0.02 − 0.08
  'whatsapp-status': 0.06, // 0.12 + 0.02 − 0.08
  linkedin: 0.10, // 0.16 + 0.02 − 0.08
  'snapchat-spotlight': 0.12, // 0.18 + 0.02 − 0.08
  'x-video': 0.16, // 0.22 + 0.02 − 0.08
  threads: 0.10, // 0.16 + 0.02 − 0.08
  kwai: 0.14, // 0.20 + 0.02 − 0.08
  pinterest: 0.35, // 0.41 + 0.02 − 0.08 (Pinterest's published 790px bottom margin)
  telegram: 0.02, // 0.08 + 0.02 − 0.08 (caption below media, minimal insets)
  likee: 0.14, // 0.20 + 0.02 − 0.08 (mirrors TikTok immersive surface)
  'facebook-feed': 0.02, // 0.08 + 0.02 − 0.08
  youtube: 0.02, // 0.08 + 0.02 − 0.08
};
assert.equal(PLATFORM_PRESETS.length, 15);
for (const preset of PLATFORM_PRESETS) {
  const expected = EXPECTED_OFFSET_Y[preset.id];
  assert.ok(expected !== undefined, `no expected lift for ${preset.id}`);
  assert.equal(requiredCaptionSafeLiftOffsetY(preset.safeArea.bottom), expected, `${preset.id} lift`);
  // Lifted base clears the danger band by exactly the 2% margin.
  assert.equal(
    Math.round((CAPTION_BASE_BOTTOM_RATIO + expected - preset.safeArea.bottom) * 10_000) / 10_000,
    0.02,
    `${preset.id} margin`,
  );
}

const base = (
  extra: Pick<CaptionsData, 'layout' | 'sourceEntries' | 'layoutPolicy'> = {},
): CaptionsData => ({ enabled: true, template: 'plain', pacing: 'phrase', ...extra });

// Default captions (no layout = bottom-center at 8%) lift to the safe line.
const lifted = liftCaptionsAboveSafeArea(base(), 0.2);
assert.deepEqual(
  { lifted: lifted.lifted, alreadySafe: lifted.alreadySafe, skipped: lifted.skippedNotBottom },
  { lifted: 1, alreadySafe: 0, skipped: 0 },
);
assert.deepEqual(lifted.patch?.layout, { anchor: 'bottom-center', offsetYRatio: 0.14 });

// Partially raised bottom captions go the rest of the way, keeping the
// rest of their layout; the bottom-left shorthand anchor is preserved.
const partial = liftCaptionsAboveSafeArea(
  base({ layout: { anchor: 'bottom-left', offsetXRatio: 0.1, offsetYRatio: 0.05, scale: 1.2 } }),
  0.22,
);
assert.deepEqual(partial.patch?.layout, {
  anchor: 'bottom-left', offsetXRatio: 0.1, offsetYRatio: 0.16, scale: 1.2,
});

// Already safe (above, or exactly on the line) never moves and never lowers.
for (const offsetYRatio of [0.14, 0.2, 0.5]) {
  const safe = liftCaptionsAboveSafeArea(
    base({ layout: { anchor: 'bottom-center', offsetYRatio } }), 0.2,
  );
  assert.equal(safe.patch, null, `offset ${offsetYRatio} stays`);
  assert.deepEqual([safe.lifted, safe.alreadySafe, safe.skippedNotBottom], [0, 1, 0]);
}

// Non-bottom anchors are reported, never moved silently.
for (const anchor of ['top', 'top-left', 'top-center', 'top-right', 'center',
  'middle-left', 'middle-center', 'middle-right'] as const) {
  assert.equal(isBottomCaptionAnchor(anchor), false, anchor);
  const skipped = liftCaptionsAboveSafeArea(
    base({ layout: { anchor, offsetYRatio: 0 } }), 0.2,
  );
  assert.equal(skipped.patch, null, `${anchor} untouched`);
  assert.deepEqual([skipped.lifted, skipped.alreadySafe, skipped.skippedNotBottom], [0, 0, 1]);
}
for (const anchor of [undefined, 'bottom', 'bottom-left', 'bottom-center', 'bottom-right'] as const) {
  assert.equal(isBottomCaptionAnchor(anchor), true, String(anchor));
}

// Multi-lane: per-entry bottom anchor + shared-layout lane lift, top lane
// is skipped; only the bottom entry's offset changes in sourceEntries.
const multi = liftCaptionsAboveSafeArea(base({
  sourceEntries: [
    { id: 'a', itemId: 'i1', anchor: 'bottom-center', offsetYRatio: 0 },
    { id: 'b', itemId: 'i2', anchor: 'top-center', offsetYRatio: 0.08 },
    { id: 'c', itemId: 'i3' },
  ],
}), 0.18);
assert.deepEqual([multi.lifted, multi.alreadySafe, multi.skippedNotBottom], [2, 0, 1]);
assert.equal(multi.patch?.layout?.offsetYRatio, 0.12);
assert.equal(multi.patch?.sourceEntries?.find((e) => e.id === 'a')?.offsetYRatio, 0.12);
assert.equal(multi.patch?.sourceEntries?.find((e) => e.id === 'b')?.offsetYRatio, 0.08);
assert.equal(multi.patch?.sourceEntries?.find((e) => e.id === 'c')?.offsetYRatio, undefined);

// Manual slots: two lanes sharing one bottom slot lift that slot once;
// the entries themselves are not rewritten.
const slotted = liftCaptionsAboveSafeArea(base({
  layoutPolicy: {
    mode: 'manual-slots',
    slots: [
      { id: 'low', anchor: 'bottom-center', offsetYRatio: 0 },
      { id: 'high', anchor: 'top-center', offsetYRatio: 0.08 },
    ],
  },
  sourceEntries: [
    { id: 'a', itemId: 'i1', slotId: 'low' },
    { id: 'b', itemId: 'i2', slotId: 'low' },
    { id: 'c', itemId: 'i3', slotId: 'high' },
  ],
}), 0.2);
assert.deepEqual([slotted.lifted, slotted.alreadySafe, slotted.skippedNotBottom], [1, 0, 1]);
assert.equal(slotted.patch?.sourceEntries, undefined);
assert.equal(
  slotted.patch?.layoutPolicy?.mode === 'manual-slots'
    ? slotted.patch.layoutPolicy.slots.find((s) => s.id === 'low')?.offsetYRatio
    : null,
  0.14,
);

// Single-lane policy renders at the shared layout, so a top-anchored entry
// is not a placement and must not block or be counted.
const singleLane = liftCaptionsAboveSafeArea(base({
  layoutPolicy: { mode: 'single-lane' },
  sourceEntries: [{ id: 'a', itemId: 'i1', anchor: 'top-center', offsetYRatio: 0.08 }],
}), 0.2);
assert.deepEqual([singleLane.lifted, singleLane.skippedNotBottom], [1, 0]);
assert.equal(singleLane.patch?.layout?.offsetYRatio, 0.14);
assert.equal(singleLane.patch?.sourceEntries, undefined);

// Invisible lanes never render: not lifted, not counted. All invisible
// means there is nothing to lift at all.
const withHidden = liftCaptionsAboveSafeArea(base({
  sourceEntries: [
    { id: 'a', itemId: 'i1', anchor: 'bottom-center', offsetYRatio: 0 },
    { id: 'b', itemId: 'i2', anchor: 'top-center', visible: false },
  ],
}), 0.2);
assert.deepEqual([withHidden.lifted, withHidden.skippedNotBottom], [1, 0]);
const allHidden = liftCaptionsAboveSafeArea(base({
  sourceEntries: [{ id: 'a', itemId: 'i1', anchor: 'bottom-center', visible: false }],
}), 0.2);
assert.deepEqual(
  [allHidden.lifted, allHidden.alreadySafe, allHidden.skippedNotBottom, allHidden.patch],
  [0, 0, 0, null],
);

// PreviewPanel wiring: the lift button sits beside the platform selector,
// reuses the persisted platform choice, and applies through the normal
// per-track updateCaptions path (undoable), never a side channel.
const panel = readFileSync(new URL('../components/PreviewPanel.tsx', import.meta.url), 'utf8');
assert.match(panel, /import \{ liftCaptionsAboveSafeArea \} from '\.\.\/captions\/captionSafeLift'/);
// The persisted platform choice is the shared platformSelection module's
// (original preview key, now unified with the export preset picker).
const selection = readFileSync(new URL('../export/platformSelection.ts', import.meta.url), 'utf8');
assert.match(selection, /cc\.safeZonePlatform\.v1/);
assert.match(panel, /loadPlatformSelection/);
assert.doesNotMatch(panel, /cc\.safeZonePlatform\.v1/);
assert.match(panel, /liftCaptionsAboveSafeArea\(captions, safePlatform\.safeArea\.bottom\)/);
assert.match(panel, /onUpdateCaptions\(result\.patch, id\)/);
assert.match(panel, /disabled=\{!safePlatform\}/);
for (const key of [
  '抬高字幕避开平台按钮',
  '把底部字幕抬到所选平台安全区上方（已更高的位置不会降低）',
  '先选择一个平台，再抬高字幕',
  '已把 {count} 处底部字幕抬到 {platform} 安全区上方',
  '字幕已经在 {platform} 安全区上方，无需抬高',
  '只有底部锚定的字幕能一键抬高；当前字幕不在底部，未做修改',
  '已抬高 {count} 处底部字幕；另有 {skipped} 处不在底部，未修改',
  '底部字幕已在安全区上方；另有 {skipped} 处不在底部，未修改',
  '没有可见字幕可抬高',
]) {
  assert.ok(panel.includes(`t('${key}'`) || panel.includes(`t("${key}"`), `panel uses ${key}`);
  for (const dict of ['en', 'ar']) {
    const text = readFileSync(
      new URL(`../i18n/dict/${dict}/components.ts`, import.meta.url), 'utf8',
    );
    assert.ok(text.includes(`'${key}':`), `${dict} dict has ${key}`);
  }
}

console.log('captionSafeLift.verify: 15 platform lifts + already-safe + non-bottom + lane/slot placements passed');
