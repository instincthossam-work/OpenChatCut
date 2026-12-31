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
for (const id of ['facebook-feed', 'youtube', 'whatsapp-status', 'linkedin', 'snapchat-spotlight', 'x-video', 'threads', 'kwai', 'pinterest', 'telegram', 'likee'] as const) {
  assert.ok(!platformPublishPack('my-short', id, 'h264', canvas).content.includes('#'),
    `${id} suggests no hashtag`);
}
// WhatsApp Status pack: own suffix everywhere (pack/video/cover/SRT),
// platform named in the sheet, no platform hashtag tag added — the
// user's own tags still pass through, in pack and caption alike.
const whatsappPack = platformPublishPack(
  'my-short', 'whatsapp-status', 'h264', canvas, undefined, { hasSubtitles: true },
);
assert.equal(whatsappPack.filename, 'my-short-whatsapp-status-publish.txt');
assert.equal(whatsappPack.videoFilename, 'my-short-whatsapp-status.mp4');
assert.equal(whatsappPack.coverFilename, 'my-short-whatsapp-status-cover.jpg');
assert.equal(whatsappPack.subtitlesFilename, 'my-short-whatsapp-status.srt');
assert.equal(whatsappPack.presetId, 'whatsapp-status');
assert.ok(whatsappPack.content.includes('المنصة: WhatsApp Status'));
assert.ok(whatsappPack.content.includes('1080×1920 (9:16)'));
assert.ok(
  platformPublishPack('my-short', 'whatsapp-status', 'h264', canvas,
    { title: 'عنوان', hashtags: 'ai' }).content.includes('الهاشتاجات:\n#ai\n'),
  'whatsapp pack keeps only the user tags, no platform tag prepended',
);
assert.equal(
  buildPublishCaptionText('whatsapp-status', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'whatsapp caption adds no platform tag',
);
assert.equal(
  buildPublishCaptionText('whatsapp-status', { description: 'بس كابشن الحالة' }),
  'بس كابشن الحالة',
  'whatsapp caption is the typed text only',
);
// LinkedIn pack: own suffix everywhere (pack/video/cover/SRT),
// platform named in the sheet, no suggested '#LinkedIn' tag — the
// user's own tags still pass through, in pack and caption alike.
const linkedinPack = platformPublishPack(
  'my-short', 'linkedin', 'h264', canvas, undefined, { hasSubtitles: true },
);
assert.equal(linkedinPack.filename, 'my-short-linkedin-publish.txt');
assert.equal(linkedinPack.videoFilename, 'my-short-linkedin.mp4');
assert.equal(linkedinPack.coverFilename, 'my-short-linkedin-cover.jpg');
assert.equal(linkedinPack.subtitlesFilename, 'my-short-linkedin.srt');
assert.equal(linkedinPack.presetId, 'linkedin');
assert.ok(linkedinPack.content.includes('المنصة: LinkedIn'));
assert.ok(linkedinPack.content.includes('1080×1920 (9:16)'));
assert.ok(
  platformPublishPack('my-short', 'linkedin', 'h264', canvas,
    { title: 'عنوان', hashtags: 'ai' }).content.includes('الهاشتاجات:\n#ai\n'),
  'linkedin pack keeps only the user tags, no platform tag prepended',
);
assert.equal(
  buildPublishCaptionText('linkedin', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'linkedin caption adds no platform tag',
);
assert.equal(
  buildPublishCaptionText('linkedin', { description: 'بس نص المنشور' }),
  'بس نص المنشور',
  'linkedin caption is the typed text only',
);
// Snapchat Spotlight pack: own suffix everywhere (pack/video/cover/
// SRT), platform named in the sheet, no suggested '#Spotlight' tag —
// discovery runs on the user's own topics, which pass through in
// pack and caption alike.
const snapchatPack = platformPublishPack(
  'my-short', 'snapchat-spotlight', 'h264', canvas, undefined, { hasSubtitles: true },
);
assert.equal(snapchatPack.filename, 'my-short-snapchat-spotlight-publish.txt');
assert.equal(snapchatPack.videoFilename, 'my-short-snapchat-spotlight.mp4');
assert.equal(snapchatPack.coverFilename, 'my-short-snapchat-spotlight-cover.jpg');
assert.equal(snapchatPack.subtitlesFilename, 'my-short-snapchat-spotlight.srt');
assert.equal(snapchatPack.presetId, 'snapchat-spotlight');
assert.ok(snapchatPack.content.includes('المنصة: Snapchat Spotlight'));
assert.ok(snapchatPack.content.includes('1080×1920 (9:16)'));
assert.ok(
  platformPublishPack('my-short', 'snapchat-spotlight', 'h264', canvas,
    { title: 'عنوان', hashtags: 'ai' }).content.includes('الهاشتاجات:\n#ai\n'),
  'snapchat-spotlight pack keeps only the user tags, no platform tag prepended',
);
assert.equal(
  buildPublishCaptionText('snapchat-spotlight', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'snapchat-spotlight caption adds no platform tag',
);
assert.equal(
  buildPublishCaptionText('snapchat-spotlight', { description: 'بس وصف سبوتلايت' }),
  'بس وصف سبوتلايت',
  'snapchat-spotlight caption is the typed text only',
);
// X (Twitter) pack: own suffix everywhere (pack/video/cover/SRT),
// platform named in the sheet, no suggested '#X'/'#Twitter' tag —
// the user's own tags still pass through, in pack and caption alike.
const xPack = platformPublishPack(
  'my-short', 'x-video', 'h264', canvas, undefined, { hasSubtitles: true },
);
assert.equal(xPack.filename, 'my-short-x-video-publish.txt');
assert.equal(xPack.videoFilename, 'my-short-x-video.mp4');
assert.equal(xPack.coverFilename, 'my-short-x-video-cover.jpg');
assert.equal(xPack.subtitlesFilename, 'my-short-x-video.srt');
assert.equal(xPack.presetId, 'x-video');
assert.ok(xPack.content.includes('المنصة: X (Twitter)'));
assert.ok(xPack.content.includes('1080×1920 (9:16)'));
assert.ok(
  platformPublishPack('my-short', 'x-video', 'h264', canvas,
    { title: 'عنوان', hashtags: 'ai' }).content.includes('الهاشتاجات:\n#ai\n'),
  'x-video pack keeps only the user tags, no platform tag prepended',
);
assert.equal(
  buildPublishCaptionText('x-video', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'x-video caption adds no platform tag',
);
assert.equal(
  buildPublishCaptionText('x-video', { description: 'بس نص المنشور' }),
  'بس نص المنشور',
  'x-video caption is the typed text only',
);
// Threads pack: own suffix everywhere (pack/video/cover/SRT),
// platform named in the sheet, no suggested tag — a suggested tag
// would consume the post's single topic-tag slot, so only the
// user's own tag passes through, in pack and caption alike.
const threadsPack = platformPublishPack(
  'my-short', 'threads', 'h264', canvas, undefined, { hasSubtitles: true },
);
assert.equal(threadsPack.filename, 'my-short-threads-publish.txt');
assert.equal(threadsPack.videoFilename, 'my-short-threads.mp4');
assert.equal(threadsPack.coverFilename, 'my-short-threads-cover.jpg');
assert.equal(threadsPack.subtitlesFilename, 'my-short-threads.srt');
assert.equal(threadsPack.presetId, 'threads');
assert.ok(threadsPack.content.includes('المنصة: Threads'));
assert.ok(threadsPack.content.includes('1080×1920 (9:16)'));
assert.ok(
  platformPublishPack('my-short', 'threads', 'h264', canvas,
    { title: 'عنوان', hashtags: 'ai' }).content.includes('الهاشتاجات:\n#ai\n'),
  'threads pack keeps only the user tag, no platform tag prepended',
);
assert.equal(
  buildPublishCaptionText('threads', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'threads caption adds no platform tag',
);
assert.equal(
  buildPublishCaptionText('threads', { description: 'بس نص المنشور' }),
  'بس نص المنشور',
  'threads caption is the typed text only',
);
// Kwai pack: own suffix everywhere (pack/video/cover/SRT),
// platform named in the sheet, no suggested tag ('#Kwai' is not a
// discovery norm) — only the user's own tag passes through, in
// pack and caption alike.
const kwaiPack = platformPublishPack(
  'my-short', 'kwai', 'h264', canvas, undefined, { hasSubtitles: true },
);
assert.equal(kwaiPack.filename, 'my-short-kwai-publish.txt');
assert.equal(kwaiPack.videoFilename, 'my-short-kwai.mp4');
assert.equal(kwaiPack.coverFilename, 'my-short-kwai-cover.jpg');
assert.equal(kwaiPack.subtitlesFilename, 'my-short-kwai.srt');
assert.equal(kwaiPack.presetId, 'kwai');
assert.ok(kwaiPack.content.includes('المنصة: Kwai'));
assert.ok(kwaiPack.content.includes('1080×1920 (9:16)'));
assert.ok(
  platformPublishPack('my-short', 'kwai', 'h264', canvas,
    { title: 'عنوان', hashtags: 'ai' }).content.includes('الهاشتاجات:\n#ai\n'),
  'kwai pack keeps only the user tag, no platform tag prepended',
);
assert.equal(
  buildPublishCaptionText('kwai', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'kwai caption adds no platform tag',
);
assert.equal(
  buildPublishCaptionText('kwai', { description: 'بس نص المنشور' }),
  'بس نص المنشور',
  'kwai caption is the typed text only',
);
// Pinterest pack: own suffix everywhere (pack/video/cover/SRT),
// platform named in the sheet, no suggested tag (discovery is
// keyword/search based; '#Pinterest' is not a discovery norm) —
// only the user's own tag passes through, in pack and caption alike.
const pinterestPack = platformPublishPack(
  'my-short', 'pinterest', 'h264', canvas, undefined, { hasSubtitles: true },
);
assert.equal(pinterestPack.filename, 'my-short-pinterest-publish.txt');
assert.equal(pinterestPack.videoFilename, 'my-short-pinterest.mp4');
assert.equal(pinterestPack.coverFilename, 'my-short-pinterest-cover.jpg');
assert.equal(pinterestPack.subtitlesFilename, 'my-short-pinterest.srt');
assert.equal(pinterestPack.presetId, 'pinterest');
assert.ok(pinterestPack.content.includes('المنصة: Pinterest'));
assert.ok(pinterestPack.content.includes('1080×1920 (9:16)'));
assert.ok(
  platformPublishPack('my-short', 'pinterest', 'h264', canvas,
    { title: 'عنوان', hashtags: 'ai' }).content.includes('الهاشتاجات:\n#ai\n'),
  'pinterest pack keeps only the user tag, no platform tag prepended',
);
assert.equal(
  buildPublishCaptionText('pinterest', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'pinterest caption adds no platform tag',
);
assert.equal(
  buildPublishCaptionText('pinterest', { description: 'بس نص المنشور' }),
  'بس نص المنشور',
  'pinterest caption is the typed text only',
);
// Telegram pack: own suffix everywhere (pack/video/cover/SRT),
// platform named in the sheet, no suggested tag (channel discovery
// runs on links/search; '#Telegram' is not a discovery norm) —
// only the user's own tag passes through, in pack and caption alike.
const telegramPack = platformPublishPack(
  'my-short', 'telegram', 'h264', canvas, undefined, { hasSubtitles: true },
);
assert.equal(telegramPack.filename, 'my-short-telegram-publish.txt');
assert.equal(telegramPack.videoFilename, 'my-short-telegram.mp4');
assert.equal(telegramPack.coverFilename, 'my-short-telegram-cover.jpg');
assert.equal(telegramPack.subtitlesFilename, 'my-short-telegram.srt');
assert.equal(telegramPack.presetId, 'telegram');
assert.ok(telegramPack.content.includes('المنصة: Telegram'));
assert.ok(telegramPack.content.includes('1080×1920 (9:16)'));
assert.ok(
  platformPublishPack('my-short', 'telegram', 'h264', canvas,
    { title: 'عنوان', hashtags: 'ai' }).content.includes('الهاشتاجات:\n#ai\n'),
  'telegram pack keeps only the user tag, no platform tag prepended',
);
assert.equal(
  buildPublishCaptionText('telegram', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'telegram caption adds no platform tag',
);
assert.equal(
  buildPublishCaptionText('telegram', { description: 'بس نص المنشور' }),
  'بس نص المنشور',
  'telegram caption is the typed text only',
);

const likeePack = platformPublishPack(
  'my-short', 'likee', 'h264', canvas, undefined, { hasSubtitles: true },
);
assert.equal(likeePack.filename, 'my-short-likee-publish.txt');
assert.equal(likeePack.videoFilename, 'my-short-likee.mp4');
assert.equal(likeePack.coverFilename, 'my-short-likee-cover.jpg');
assert.equal(likeePack.subtitlesFilename, 'my-short-likee.srt');
assert.equal(likeePack.presetId, 'likee');
assert.ok(likeePack.content.includes('المنصة: Likee'));
assert.ok(likeePack.content.includes('1080×1920 (9:16)'));
assert.ok(
  platformPublishPack('my-short', 'likee', 'h264', canvas,
    { title: 'عنوان', hashtags: 'ai' }).content.includes('الهاشتاجات:\n#ai\n'),
  'likee pack keeps only the user tag, no platform tag prepended',
);
assert.equal(
  buildPublishCaptionText('likee', { title: 'عنوان', hashtags: 'ai' }),
  'عنوان\n\n#ai',
  'likee caption adds no platform tag',
);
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

// Pinned comment: a typed comment appends after the hashtags (and after
// the chapters section when present) under its exact header, exposed as
// pinnedComment; empty / whitespace / hostile values add no section and
// the content stays byte-identical, with pinnedComment null.
const pinnedMeta = {
  title: 'عنوان', description: 'وصف', hashtags: 'ai',
  pinnedComment: 'رابط الكورس في أول تعليق\nثبّته بعد النشر',
};
const withPinned = platformPublishPack('my-short', 'youtube-shorts', 'h264', canvas, pinnedMeta);
assert.equal(withPinned.pinnedComment, pinnedMeta.pinnedComment, 'pinned comment exposed');
assert.ok(
  withPinned.content.includes(
    'الهاشتاجات:\n#Shorts #ai\n\nتعليق مثبّت (انسخه وثبّته بعد النشر):\n'
      + 'رابط الكورس في أول تعليق\nثبّته بعد النشر\n',
  ),
  'pinned section after hashtags under its header',
);
const chaptersLine = '00:00 مقدمة\n00:30 شرح\n01:00 خاتمة';
const withBoth = platformPublishPack('my-short', 'youtube', 'h264', canvas, pinnedMeta,
  { chaptersText: chaptersLine });
assert.equal(withBoth.chaptersText, chaptersLine);
assert.ok(
  withBoth.content.indexOf('فصول يوتيوب (انسخها في الوصف):')
    < withBoth.content.indexOf('تعليق مثبّت (انسخه وثبّته بعد النشر):'),
  'pinned section after the chapters section',
);
assert.ok(withBoth.content.endsWith(`${pinnedMeta.pinnedComment}\n`),
  'pinned comment is the last section');
const noPinned = platformPublishPack('my-short', 'youtube-shorts', 'h264', canvas,
  { title: 'عنوان', description: 'وصف', hashtags: 'ai' });
assert.equal(noPinned.pinnedComment, null, 'absent pinned comment → null');
assert.ok(!noPinned.content.includes('تعليق مثبّت'), 'absent pinned comment → no section');
for (const meta of [
  { title: 'عنوان', description: 'وصف', hashtags: 'ai', pinnedComment: '' },
  { title: 'عنوان', description: 'وصف', hashtags: 'ai', pinnedComment: '  \n ' },
  { title: 'عنوان', description: 'وصف', hashtags: 'ai', pinnedComment: ' \u0000 ' },
  { title: 'عنوان', description: 'وصف', hashtags: 'ai', pinnedComment: 42 as unknown as string },
]) {
  const pack = platformPublishPack('my-short', 'youtube-shorts', 'h264', canvas, meta);
  assert.equal(pack.pinnedComment, null, 'empty/hostile pinned comment → null');
  assert.equal(pack.content, noPinned.content,
    'empty/hostile pinned comment → content byte-identical');
}
// The caption never carries the pinned comment — it is a comment, not
// post text; a lone pinned comment is not a caption either.
assert.equal(
  buildPublishCaptionText('youtube-shorts', pinnedMeta),
  'عنوان\n\nوصف\n\n#Shorts #ai',
  'caption excludes the pinned comment',
);
assert.equal(
  buildPublishCaptionText('youtube-shorts', { pinnedComment: 'بس تعليق مثبّت' }), '',
  'pinned comment alone copies no caption',
);

// Wiring guard: pinned textarea near the publish fields (rows=2, capped,
// persisted through updatePublishMeta) and its copy button next to copy
// caption, disabled while empty, copied/failed feedback through t().
for (const token of [
  "t('置顶评论')",
  "placeholder={t('输入置顶评论（可选）')}",
  'rows={2}',
  'maxLength={PUBLISH_PINNED_COMMENT_MAX}',
  'value={publishMeta.pinnedComment}',
  'updatePublishMeta({ pinnedComment: event.target.value })',
  "t('置顶评论会进入发布包，发布后粘贴为第一条评论并置顶。')",
  "t('复制置顶评论')",
  "t('置顶评论已复制')",
  "t('复制置顶评论失败，请手动复制')",
  'disabled={busy || publishMeta.pinnedComment.trim().length === 0}',
  'setPinnedCopyState(copied ? \'copied\' : \'failed\')',
]) {
  assert.ok(tabs.includes(token), `ExportDialogTabs wires ${token}`);
}
assert.ok(
  tabs.indexOf("t('发布标签')") < tabs.indexOf("t('置顶评论')")
    && tabs.indexOf("t('置顶评论')") < tabs.indexOf("t('下载发布包')"),
  'pinned field sits with the publish fields, above the pack button',
);
assert.ok(
  tabs.indexOf("t('复制发布文本')") < tabs.indexOf("t('复制置顶评论')"),
  'pinned copy button sits after copy caption',
);
const chooseBodyPinned = tabs.slice(tabs.indexOf('const choosePreset'), tabs.indexOf('const manual'));
assert.ok(chooseBodyPinned.includes("setPinnedCopyState('');"),
  'preset switch resets pinned copy state');

console.log(`platformPublishPack.verify OK (${PLATFORM_PRESETS.length} presets pack name/content, generic canvas, BOM, placeholders, copy caption, subtitles line, pinned comment section)`);
