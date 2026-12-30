import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { platformCoverPlan } from './platformCover';
import { PLATFORM_PRESETS } from './platformPresets';
import { platformPublishPack } from './platformPublishPack';

const canvas = { width: 1080, height: 1920, durationSeconds: 42.6 };

// Every preset names the pack '<base>-<presetId>-publish.txt', next to the
// video/cover, and the content carries the preset's target size and ratio.
for (const preset of PLATFORM_PRESETS) {
  const pack = platformPublishPack('my-short', preset.id, 'h264', canvas);
  assert.equal(pack.filename, `my-short-${preset.id}-publish.txt`, `${preset.id} pack name`);
  assert.equal(pack.videoFilename, `my-short-${preset.id}.mp4`, `${preset.id} video name`);
  assert.equal(pack.coverFilename, platformCoverPlan('my-short', preset.id, canvas).filename,
    `${preset.id} cover name matches platformCoverPlan`);
  assert.equal(pack.presetId, preset.id);
  assert.ok(pack.content.includes(`${preset.width}×${preset.height} (${preset.ratio})`),
    `${preset.id} target dimensions/ratio in content`);
}
assert.equal(
  platformPublishPack('my-short', 'tiktok', 'h264', canvas).filename,
  'my-short-tiktok-publish.txt',
);

// Generic / custom / unknown selections keep the plain '<base>-publish.txt'
// name, canvas dimensions, and no platform hashtag.
for (const selection of ['generic', 'custom', 'not-a-platform', '', undefined, null, 42]) {
  const pack = platformPublishPack('my-short', selection, 'h264', canvas);
  assert.equal(pack.filename, 'my-short-publish.txt', `${String(selection)} pack name`);
  assert.equal(pack.videoFilename, 'my-short.mp4');
  assert.equal(pack.coverFilename, 'my-short-cover.jpg');
  assert.equal(pack.presetId, null);
  assert.ok(pack.content.includes('عام (بدون منصة محددة)'), 'generic platform label');
  assert.ok(pack.content.includes('أبعاد الكانفس: 1080×1920'), 'canvas dimensions');
  assert.ok(!pack.content.includes('#'), 'no suggested hashtag when generic');
}

// Re-exporting never stacks suffixes, and switching platforms replaces.
assert.equal(
  platformPublishPack('my-short-tiktok', 'tiktok', 'h264', canvas).filename,
  'my-short-tiktok-publish.txt',
);
assert.equal(
  platformPublishPack('my-short-youtube-shorts', 'youtube', 'h264', canvas).filename,
  'my-short-youtube-publish.txt',
);
// Unicode project names keep their stem intact.
assert.equal(
  platformPublishPack('فيديو-قصير', 'tiktok', 'h264', canvas).filename,
  'فيديو-قصير-tiktok-publish.txt',
);

// Video extension follows the codec; unknown codecs fall back to mp4.
assert.equal(platformPublishPack('my-short', 'tiktok', 'h264', canvas).videoFilename,
  'my-short-tiktok.mp4');
assert.equal(platformPublishPack('my-short', 'tiktok', 'vp8', canvas).videoFilename,
  'my-short-tiktok.webm');
assert.equal(platformPublishPack('my-short', 'tiktok', 'prores', canvas).videoFilename,
  'my-short-tiktok.mov');
assert.equal(platformPublishPack('my-short', 'tiktok', 'av1', canvas).videoFilename,
  'my-short-tiktok.mp4', 'unknown codec falls back to mp4');

// Content: BOM first (exactly once) so Windows Notepad reads the Arabic,
// rounded duration, editable placeholders, and only the factual platform tag.
const shorts = platformPublishPack('my-short', 'youtube-shorts', 'h264', canvas);
assert.equal(shorts.content.charCodeAt(0), 0xFEFF, 'content starts with BOM');
assert.equal(shorts.content.indexOf('\uFEFF', 1), -1, 'BOM appears exactly once');
assert.ok(shorts.content.includes('المنصة: YouTube Shorts'));
assert.ok(shorts.content.includes('ملف الفيديو: my-short-youtube-shorts.mp4'));
assert.ok(shorts.content.includes('ملف الغلاف: my-short-youtube-shorts-cover.jpg'));
assert.ok(shorts.content.includes('المدة: 43 ثانية'), 'duration rounded to seconds');
for (const placeholder of ['[اكتب العنوان هنا]', '[اكتب الوصف هنا]', '[أضف هاشتاجاتك هنا]']) {
  assert.ok(shorts.content.includes(placeholder), `placeholder ${placeholder}`);
}
assert.ok(shorts.content.includes('#Shorts [أضف هاشتاجاتك هنا]'), 'factual platform tag suggested');
for (const [id, tag] of [
  ['instagram-reels', '#Reels'],
  ['tiktok', '#TikTok'],
  ['facebook-reels', '#Reels'],
] as const) {
  assert.ok(platformPublishPack('my-short', id, 'h264', canvas).content.includes(`${tag} [`),
    `${id} suggests ${tag}`);
}
for (const id of ['facebook-feed', 'youtube'] as const) {
  assert.ok(!platformPublishPack('my-short', id, 'h264', canvas).content.includes('#'),
    `${id} suggests no hashtag`);
}
// No invented marketing claims, prices, or guarantees anywhere in the pack.
for (const preset of PLATFORM_PRESETS) {
  const { content } = platformPublishPack('my-short', preset.id, 'h264', canvas);
  for (const banned of ['جنيه', 'EGP', 'خصم', 'ضمان', 'مجانًا', 'الأفضل']) {
    assert.ok(!content.includes(banned), `${preset.id} pack has no "${banned}" claim`);
  }
}
// A missing/broken duration reports 0 instead of NaN.
assert.ok(platformPublishPack('my-short', 'tiktok', 'h264',
  { width: 1080, height: 1920 }).content.includes('المدة: 0 ثانية'));
assert.ok(platformPublishPack('my-short', 'tiktok', 'h264',
  { width: 1080, height: 1920, durationSeconds: Number.NaN }).content.includes('المدة: 0 ثانية'));

// Wiring guard: the video tab offers the publish-pack download under the
// cover button, through the existing downloadBlob helper, disabled while
// busy or on an empty timeline.
const tabs = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
for (const token of [
  'platformPublishPack(base, presetId, video.codec, canvas, publishMeta)',
  "new Blob([publishPack.content], { type: 'text/plain;charset=utf-8' })",
  'downloadBlob(',
  "t('下载发布包')",
  'disabled={busy || state.items.length === 0}',
  'publishPack.filename',
]) {
  assert.ok(tabs.includes(token), `ExportDialogTabs wires ${token}`);
}
assert.ok(
  tabs.indexOf("t('下载封面图')") < tabs.indexOf("t('下载发布包')"),
  'publish pack sits under the cover button',
);

console.log(`platformPublishPack.verify OK (${PLATFORM_PRESETS.length} presets pack name/content, generic canvas, BOM, placeholders)`);
