import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { platformCoverPlan } from './platformCover';
import { PLATFORM_PRESETS } from './platformPresets';
import { buildPublishCaptionText, platformPublishPack } from './platformPublishPack';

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
  'platformPublishPack(base, presetId, video.codec, canvas, publishMeta, { hasSubtitles, chaptersText: youtubeChaptersText })',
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

// Copy caption: title, blank line, description, blank line, hashtags with
// the platform tag first — the same merge as the pack, no placeholders.
assert.equal(
  buildPublishCaptionText('youtube-shorts', {
    title: 'عنوان الفيديو',
    description: 'سطر أول\nسطر ثانٍ',
    hashtags: 'ai فيديو',
  }),
  'عنوان الفيديو\n\nسطر أول\nسطر ثانٍ\n\n#Shorts #ai #فيديو',
  'full caption joins fields with blank lines, platform tag first',
);
// Platform tag already typed (any case) is not duplicated in the caption.
assert.equal(
  buildPublishCaptionText('youtube-shorts', { title: 'عنوان', hashtags: '#shorts #ai' }),
  'عنوان\n\n#shorts #ai',
  'caption does not duplicate the platform tag',
);
// Generic / unknown / tag-less platforms add no platform tag.
assert.equal(
  buildPublishCaptionText('generic', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'generic caption lists user hashtags only',
);
assert.equal(
  buildPublishCaptionText('youtube', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'tag-less platform caption lists user hashtags only',
);
assert.equal(
  buildPublishCaptionText('not-a-platform', { title: 'عنوان' }),
  'عنوان',
  'unknown selection behaves as generic',
);
// Empty fields drop out: no leading/trailing or doubled blank lines.
assert.equal(buildPublishCaptionText('generic', { description: 'بس وصف' }), 'بس وصف');
assert.equal(buildPublishCaptionText('generic', { hashtags: 'ai' }), '#ai');
assert.equal(
  buildPublishCaptionText('generic', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'empty description leaves a single blank line',
);
assert.equal(
  buildPublishCaptionText('tiktok', { title: 'عنوان' }),
  'عنوان\n\n#TikTok',
  'typed title still gets the platform tag line',
);
// All fields empty (or whitespace-only) copies nothing, even with a
// platform tag available — the dialog disables the button on ''.
for (const meta of [undefined, null, {}, { title: '  ', description: ' ', hashtags: ' ,' }]) {
  assert.equal(buildPublishCaptionText('youtube-shorts', meta), '',
    'empty meta caption is empty');
  assert.equal(buildPublishCaptionText('generic', meta), '', 'empty generic caption is empty');
}
// Raw typing is canonicalized exactly like the pack (trim + hashtag form).
assert.equal(
  buildPublishCaptionText('generic', { title: '  عنوان  ', hashtags: 'AI, #ai فيديو' }),
  'عنوان\n\n#AI #فيديو',
  'caption canonicalizes raw meta',
);

// Wiring guard: copy button sits next to the publish-pack download, uses
// the pure caption builder, clipboard API with execCommand fallback, and
// honest copied/failed feedback through t().
for (const token of [
  'buildPublishCaptionText(presetId, publishMeta)',
  'navigator.clipboard.writeText',
  "document.execCommand('copy')",
  "t('复制发布文本')",
  "t('发布文本已复制')",
  "t('复制发布文本失败，请手动复制')",
  'disabled={busy || publishCaption.length === 0}',
]) {
  assert.ok(tabs.includes(token), `ExportDialogTabs wires ${token}`);
}
assert.ok(
  tabs.indexOf("t('下载发布包')") < tabs.indexOf("t('复制发布文本')"),
  'copy button sits after the publish-pack download',
);

// Subtitles: with hasSubtitles the pack names the platform SRT right
// after the cover line and exposes subtitlesFilename; without it (or
// false / hostile options) there is no line, the field is null, and
// the content is byte-identical to the no-options pack.
const withSubs = platformPublishPack('my-short', 'youtube-shorts', 'h264', canvas, undefined, { hasSubtitles: true });
assert.equal(withSubs.subtitlesFilename, 'my-short-youtube-shorts.srt');
assert.ok(withSubs.content.includes('ملف الترجمة: my-short-youtube-shorts.srt'),
  'subtitles line names the platform SRT');
assert.ok(
  withSubs.content.indexOf('ملف الغلاف:') < withSubs.content.indexOf('ملف الترجمة:')
    && withSubs.content.indexOf('ملف الترجمة:') < withSubs.content.indexOf('الأبعاد المستهدفة:'),
  'subtitles line sits right after the cover line',
);
assert.equal(
  platformPublishPack('my-short', 'generic', 'h264', canvas, undefined, { hasSubtitles: true }).subtitlesFilename,
  'my-short.srt',
  'generic subtitles name has no platform suffix',
);
const noSubs = platformPublishPack('my-short', 'youtube-shorts', 'h264', canvas);
assert.equal(noSubs.subtitlesFilename, null, 'no options → subtitlesFilename null');
assert.ok(!noSubs.content.includes('ملف الترجمة'), 'no options → no subtitles line');
for (const options of [{ hasSubtitles: false }, {}, undefined,
  { hasSubtitles: 'yes' } as unknown as { hasSubtitles: boolean }]) {
  const pack = platformPublishPack('my-short', 'youtube-shorts', 'h264', canvas, undefined, options);
  assert.equal(pack.subtitlesFilename, null, 'absent/false/hostile hasSubtitles → null');
  assert.equal(pack.content, noSubs.content,
    'absent/false/hostile hasSubtitles → content identical to before');
}

console.log(`platformPublishPack.verify OK (${PLATFORM_PRESETS.length} presets pack name/content, generic canvas, BOM, placeholders, copy caption, subtitles line)`);
