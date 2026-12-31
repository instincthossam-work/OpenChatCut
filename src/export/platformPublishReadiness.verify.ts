import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assessPlatformPublishReadiness } from './platformPublishReadiness';
import enExportPanel from '../i18n/dict/en/exportPanel';
import arExportPanel from '../i18n/dict/ar/exportPanel';

const filledMeta = {
  title: 'عنوان جاهز',
  description: 'وصف جاهز للنشر',
  hashtags: '#AI #فيديو',
};
const byCode = (
  result: ReturnType<typeof assessPlatformPublishReadiness>,
  code: string,
) => result.items.find((item) => item.code === code);

// All-ready: matching 9:16 canvas, short duration, filled text.
const allReady = assessPlatformPublishReadiness({
  selection: 'youtube-shorts',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 60 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.deepEqual(
  allReady.items.map((item) => item.code),
  ['timeline', 'shape', 'duration', 'title', 'description', 'hashtags', 'cover', 'subtitles'],
  'preset with a duration ceiling gets all eight items in order, subtitles after cover',
);
assert.ok(allReady.items.every((item) => item.status === 'ok'), 'all items ok');
assert.equal(allReady.readyCount, 8);
assert.equal(allReady.totalCount, 8);
assert.equal(allReady.allReady, true);
assert.deepEqual(byCode(allReady, 'shape')?.params, { ratio: '9:16' });
assert.deepEqual(byCode(allReady, 'duration')?.params, { max: 180 });
assert.deepEqual(byCode(allReady, 'hashtags')?.params, { count: 2 });

// Empty meta: text items missing, the rest still ok; math holds.
const emptyMeta = assessPlatformPublishReadiness({
  selection: 'youtube-shorts',
  meta: {},
  canvas: { width: 1080, height: 1920, durationSeconds: 60 },
  hasTimelineItems: true,
});
for (const code of ['title', 'description', 'hashtags']) {
  assert.equal(byCode(emptyMeta, code)?.status, 'missing', `${code} missing on empty meta`);
}
assert.equal(emptyMeta.readyCount, 4);
assert.equal(emptyMeta.totalCount, 8);
assert.equal(byCode(emptyMeta, 'subtitles')?.status, 'missing',
  'undefined hasSubtitles counts as missing');
assert.equal(emptyMeta.allReady, false);
// Whitespace-only title/description and tag-less hashtags are missing too.
const blankMeta = assessPlatformPublishReadiness({
  selection: 'tiktok',
  meta: { title: '   ', description: ' \n ', hashtags: '   ' },
  canvas: { width: 1080, height: 1920, durationSeconds: 60 },
  hasTimelineItems: true,
});
for (const code of ['title', 'description', 'hashtags']) {
  assert.equal(byCode(blankMeta, code)?.status, 'missing', `${code} missing on blank meta`);
}

// Over-limit text warns (passing the limit issue through), never missing.
const longTitle = assessPlatformPublishReadiness({
  selection: 'youtube',
  meta: { ...filledMeta, title: 'a'.repeat(101) },
  canvas: { width: 1920, height: 1080, durationSeconds: 3600 },
  hasTimelineItems: true,
});
assert.equal(byCode(longTitle, 'title')?.status, 'warn');
assert.deepEqual(byCode(longTitle, 'title')?.params, { actual: 101, limit: 100 });
assert.equal(byCode(longTitle, 'duration'), undefined,
  'preset without a duration ceiling gets no duration item');
assert.equal(longTitle.totalCount, 7);
assert.equal(longTitle.readyCount, 5);

const longCaption = assessPlatformPublishReadiness({
  selection: 'tiktok',
  meta: { ...filledMeta, description: 'd'.repeat(2200) },
  canvas: { width: 1080, height: 1920, durationSeconds: 60 },
  hasTimelineItems: true,
});
assert.equal(byCode(longCaption, 'description')?.status, 'warn',
  'caption_too_long warns on the description item');

const manyTags = assessPlatformPublishReadiness({
  selection: 'instagram-reels',
  meta: {
    ...filledMeta,
    hashtags: Array.from({ length: 30 }, (_, i) => `#t${i}`).join(' '),
  },
  canvas: { width: 1080, height: 1920, durationSeconds: 60 },
  hasTimelineItems: true,
});
assert.equal(byCode(manyTags, 'hashtags')?.status, 'warn',
  'too_many_hashtags warns on the hashtags item');
assert.deepEqual(byCode(manyTags, 'hashtags')?.params, { actual: 31, limit: 30 });

// Shape: aspect mismatch and below-target canvas both warn via the
// preset assessment; duration over the ceiling warns separately.
const wrongShape = assessPlatformPublishReadiness({
  selection: 'youtube-shorts',
  meta: filledMeta,
  canvas: { width: 1920, height: 1080, durationSeconds: 60 },
  hasTimelineItems: true,
});
assert.equal(byCode(wrongShape, 'shape')?.status, 'warn', 'aspect mismatch warns');
assert.equal(byCode(wrongShape, 'duration')?.status, 'ok');
const smallCanvas = assessPlatformPublishReadiness({
  selection: 'youtube-shorts',
  meta: filledMeta,
  canvas: { width: 540, height: 960, durationSeconds: 60 },
  hasTimelineItems: true,
});
assert.equal(byCode(smallCanvas, 'shape')?.status, 'warn', 'canvas below target warns');
const longDuration = assessPlatformPublishReadiness({
  selection: 'youtube-shorts',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 200 },
  hasTimelineItems: true,
});
assert.equal(byCode(longDuration, 'duration')?.status, 'warn', 'duration over ceiling warns');
assert.deepEqual(byCode(longDuration, 'duration')?.params, { duration: 200, max: 180 });
assert.equal(byCode(longDuration, 'shape')?.status, 'ok');

// WhatsApp Status: same eight items, duration ceiling 60 — exactly
// 60s is ok, 61s warns; an over-1024 caption warns on description.
const whatsappReady = assessPlatformPublishReadiness({
  selection: 'whatsapp-status',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 60 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.deepEqual(
  whatsappReady.items.map((item) => item.code),
  ['timeline', 'shape', 'duration', 'title', 'description', 'hashtags', 'cover', 'subtitles'],
  'whatsapp-status gets all eight items in order',
);
assert.equal(whatsappReady.readyCount, 8);
assert.equal(whatsappReady.totalCount, 8);
assert.equal(whatsappReady.allReady, true);
assert.deepEqual(byCode(whatsappReady, 'shape')?.params, { ratio: '9:16' });
assert.deepEqual(byCode(whatsappReady, 'duration')?.params, { max: 60 });
const whatsappLong = assessPlatformPublishReadiness({
  selection: 'whatsapp-status',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 61 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.equal(byCode(whatsappLong, 'duration')?.status, 'warn',
  'whatsapp duration over 60 warns');
assert.deepEqual(byCode(whatsappLong, 'duration')?.params, { duration: 61, max: 60 });
assert.equal(whatsappLong.readyCount, 7);
assert.equal(whatsappLong.allReady, false);
const whatsappCaption = assessPlatformPublishReadiness({
  selection: 'whatsapp-status',
  meta: { ...filledMeta, description: 'd'.repeat(1025) },
  canvas: { width: 1080, height: 1920, durationSeconds: 30 },
  hasTimelineItems: true,
});
assert.equal(byCode(whatsappCaption, 'description')?.status, 'warn',
  'whatsapp caption over 1024 warns on the description item');
assert.equal(byCode(whatsappCaption, 'hashtags')?.status, 'ok',
  'whatsapp hashtags never warn on count');

// LinkedIn: same eight items, duration ceiling 600 — exactly 600s
// is ok, 601s warns; an over-3000 caption warns on description.
const linkedinReady = assessPlatformPublishReadiness({
  selection: 'linkedin',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 600 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.deepEqual(
  linkedinReady.items.map((item) => item.code),
  ['timeline', 'shape', 'duration', 'title', 'description', 'hashtags', 'cover', 'subtitles'],
  'linkedin gets all eight items in order',
);
assert.equal(linkedinReady.readyCount, 8);
assert.equal(linkedinReady.totalCount, 8);
assert.equal(linkedinReady.allReady, true);
assert.deepEqual(byCode(linkedinReady, 'shape')?.params, { ratio: '9:16' });
assert.deepEqual(byCode(linkedinReady, 'duration')?.params, { max: 600 });
const linkedinLong = assessPlatformPublishReadiness({
  selection: 'linkedin',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 601 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.equal(byCode(linkedinLong, 'duration')?.status, 'warn',
  'linkedin duration over 600 warns');
assert.deepEqual(byCode(linkedinLong, 'duration')?.params, { duration: 601, max: 600 });
assert.equal(linkedinLong.readyCount, 7);
assert.equal(linkedinLong.allReady, false);
const linkedinCaption = assessPlatformPublishReadiness({
  selection: 'linkedin',
  meta: { ...filledMeta, description: 'd'.repeat(3001) },
  canvas: { width: 1080, height: 1920, durationSeconds: 30 },
  hasTimelineItems: true,
});
assert.equal(byCode(linkedinCaption, 'description')?.status, 'warn',
  'linkedin caption over 3000 warns on the description item');
assert.equal(byCode(linkedinCaption, 'hashtags')?.status, 'ok',
  'linkedin hashtags never warn on count');

// Snapchat Spotlight: same eight items, duration ceiling 300 —
// exactly 300s is ok, 301s warns; a caption over the tight 160
// ceiling warns on description, topic count never warns.
const snapchatReady = assessPlatformPublishReadiness({
  selection: 'snapchat-spotlight',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 300 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.deepEqual(
  snapchatReady.items.map((item) => item.code),
  ['timeline', 'shape', 'duration', 'title', 'description', 'hashtags', 'cover', 'subtitles'],
  'snapchat-spotlight gets all eight items in order',
);
assert.equal(snapchatReady.readyCount, 8);
assert.equal(snapchatReady.totalCount, 8);
assert.equal(snapchatReady.allReady, true);
assert.deepEqual(byCode(snapchatReady, 'shape')?.params, { ratio: '9:16' });
assert.deepEqual(byCode(snapchatReady, 'duration')?.params, { max: 300 });
const snapchatLong = assessPlatformPublishReadiness({
  selection: 'snapchat-spotlight',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 301 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.equal(byCode(snapchatLong, 'duration')?.status, 'warn',
  'snapchat-spotlight duration over 300 warns');
assert.deepEqual(byCode(snapchatLong, 'duration')?.params, { duration: 301, max: 300 });
assert.equal(snapchatLong.readyCount, 7);
assert.equal(snapchatLong.allReady, false);
const snapchatCaption = assessPlatformPublishReadiness({
  selection: 'snapchat-spotlight',
  meta: { ...filledMeta, description: 'd'.repeat(161) },
  canvas: { width: 1080, height: 1920, durationSeconds: 30 },
  hasTimelineItems: true,
});
assert.equal(byCode(snapchatCaption, 'description')?.status, 'warn',
  'snapchat-spotlight caption over 160 warns on the description item');
assert.equal(byCode(snapchatCaption, 'hashtags')?.status, 'ok',
  'snapchat-spotlight topics never warn on count');

// X (Twitter): same eight items, duration ceiling 140 —
// exactly 140s is ok, 141s warns; a caption over the 280
// free-account ceiling warns on description, hashtag count
// never warns.
const xReady = assessPlatformPublishReadiness({
  selection: 'x-video',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 140 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.deepEqual(
  xReady.items.map((item) => item.code),
  ['timeline', 'shape', 'duration', 'title', 'description', 'hashtags', 'cover', 'subtitles'],
  'x-video gets all eight items in order',
);
assert.equal(xReady.readyCount, 8);
assert.equal(xReady.totalCount, 8);
assert.equal(xReady.allReady, true);
assert.deepEqual(byCode(xReady, 'shape')?.params, { ratio: '9:16' });
assert.deepEqual(byCode(xReady, 'duration')?.params, { max: 140 });
const xLong = assessPlatformPublishReadiness({
  selection: 'x-video',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 141 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.equal(byCode(xLong, 'duration')?.status, 'warn',
  'x-video duration over 140 warns');
assert.deepEqual(byCode(xLong, 'duration')?.params, { duration: 141, max: 140 });
assert.equal(xLong.readyCount, 7);
assert.equal(xLong.allReady, false);
const xCaption = assessPlatformPublishReadiness({
  selection: 'x-video',
  meta: { ...filledMeta, description: 'd'.repeat(281) },
  canvas: { width: 1080, height: 1920, durationSeconds: 30 },
  hasTimelineItems: true,
});
assert.equal(byCode(xCaption, 'description')?.status, 'warn',
  'x-video caption over 280 warns on the description item');
assert.equal(byCode(xCaption, 'hashtags')?.status, 'ok',
  'x-video hashtags never warn on count');

// Threads: same eight items, duration ceiling 300 — exactly 300s
// is ok, 301s warns; a caption over the 500 ceiling warns on
// description, and a second topic tag warns on hashtags (exactly
// one topic tag per post), so the all-ready meta carries one tag.
const threadsMeta = { ...filledMeta, hashtags: '#AI' };
const threadsReady = assessPlatformPublishReadiness({
  selection: 'threads',
  meta: threadsMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 300 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.deepEqual(
  threadsReady.items.map((item) => item.code),
  ['timeline', 'shape', 'duration', 'title', 'description', 'hashtags', 'cover', 'subtitles'],
  'threads gets all eight items in order',
);
assert.equal(threadsReady.readyCount, 8);
assert.equal(threadsReady.totalCount, 8);
assert.equal(threadsReady.allReady, true);
assert.deepEqual(byCode(threadsReady, 'shape')?.params, { ratio: '9:16' });
assert.deepEqual(byCode(threadsReady, 'duration')?.params, { max: 300 });
assert.deepEqual(byCode(threadsReady, 'hashtags')?.params, { count: 1 });
const threadsLong = assessPlatformPublishReadiness({
  selection: 'threads',
  meta: threadsMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 301 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.equal(byCode(threadsLong, 'duration')?.status, 'warn',
  'threads duration over 300 warns');
assert.deepEqual(byCode(threadsLong, 'duration')?.params, { duration: 301, max: 300 });
assert.equal(threadsLong.readyCount, 7);
assert.equal(threadsLong.allReady, false);
const threadsCaption = assessPlatformPublishReadiness({
  selection: 'threads',
  meta: { ...threadsMeta, description: 'd'.repeat(501) },
  canvas: { width: 1080, height: 1920, durationSeconds: 30 },
  hasTimelineItems: true,
});
assert.equal(byCode(threadsCaption, 'description')?.status, 'warn',
  'threads caption over 500 warns on the description item');
assert.equal(byCode(threadsCaption, 'hashtags')?.status, 'ok',
  'threads single topic tag stays ok');
const threadsTags = assessPlatformPublishReadiness({
  selection: 'threads',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 30 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.equal(byCode(threadsTags, 'hashtags')?.status, 'warn',
  'threads second topic tag warns on the hashtags item');
assert.deepEqual(byCode(threadsTags, 'hashtags')?.params, { actual: 2, limit: 1 });
assert.equal(threadsTags.readyCount, 7);
assert.equal(threadsTags.allReady, false);

// Kwai: same eight items, duration advisory 300 — exactly 300s
// is ok, 301s warns; a caption over the 2200 advisory warns on
// description; hashtag count never warns (no published cap), so
// the shared filledMeta's two tags stay ok.
const kwaiReady = assessPlatformPublishReadiness({
  selection: 'kwai',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 300 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.deepEqual(
  kwaiReady.items.map((item) => item.code),
  ['timeline', 'shape', 'duration', 'title', 'description', 'hashtags', 'cover', 'subtitles'],
  'kwai gets all eight items in order',
);
assert.equal(kwaiReady.readyCount, 8);
assert.equal(kwaiReady.totalCount, 8);
assert.equal(kwaiReady.allReady, true);
assert.deepEqual(byCode(kwaiReady, 'shape')?.params, { ratio: '9:16' });
assert.deepEqual(byCode(kwaiReady, 'duration')?.params, { max: 300 });
assert.deepEqual(byCode(kwaiReady, 'hashtags')?.params, { count: 2 });
const kwaiLong = assessPlatformPublishReadiness({
  selection: 'kwai',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 301 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.equal(byCode(kwaiLong, 'duration')?.status, 'warn',
  'kwai duration over 300 warns');
assert.deepEqual(byCode(kwaiLong, 'duration')?.params, { duration: 301, max: 300 });
assert.equal(kwaiLong.readyCount, 7);
assert.equal(kwaiLong.allReady, false);
const kwaiCaption = assessPlatformPublishReadiness({
  selection: 'kwai',
  meta: { ...filledMeta, description: 'd'.repeat(2201) },
  canvas: { width: 1080, height: 1920, durationSeconds: 30 },
  hasTimelineItems: true,
});
assert.equal(byCode(kwaiCaption, 'description')?.status, 'warn',
  'kwai caption over 2200 warns on the description item');
assert.equal(byCode(kwaiCaption, 'hashtags')?.status, 'ok',
  'kwai hashtags never warn on count');

// Pinterest: same eight items, duration ceiling 300 (Pinterest's
// stated 5-minute maximum) — exactly 300s is ok, 301s warns; a
// title over 100 warns on title and a description over 800 warns
// on description (separate boxes); hashtag count never warns (no
// published cap), so the shared filledMeta's two tags stay ok.
const pinterestReady = assessPlatformPublishReadiness({
  selection: 'pinterest',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 300 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.deepEqual(
  pinterestReady.items.map((item) => item.code),
  ['timeline', 'shape', 'duration', 'title', 'description', 'hashtags', 'cover', 'subtitles'],
  'pinterest gets all eight items in order',
);
assert.equal(pinterestReady.readyCount, 8);
assert.equal(pinterestReady.totalCount, 8);
assert.equal(pinterestReady.allReady, true);
assert.deepEqual(byCode(pinterestReady, 'shape')?.params, { ratio: '9:16' });
assert.deepEqual(byCode(pinterestReady, 'duration')?.params, { max: 300 });
assert.deepEqual(byCode(pinterestReady, 'hashtags')?.params, { count: 2 });
const pinterestLong = assessPlatformPublishReadiness({
  selection: 'pinterest',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 301 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.equal(byCode(pinterestLong, 'duration')?.status, 'warn',
  'pinterest duration over 300 warns');
assert.deepEqual(byCode(pinterestLong, 'duration')?.params, { duration: 301, max: 300 });
assert.equal(pinterestLong.readyCount, 7);
assert.equal(pinterestLong.allReady, false);
const pinterestTitle = assessPlatformPublishReadiness({
  selection: 'pinterest',
  meta: { ...filledMeta, title: 't'.repeat(101) },
  canvas: { width: 1080, height: 1920, durationSeconds: 30 },
  hasTimelineItems: true,
});
assert.equal(byCode(pinterestTitle, 'title')?.status, 'warn',
  'pinterest title over 100 warns on the title item');
assert.deepEqual(byCode(pinterestTitle, 'title')?.params, { actual: 101, limit: 100 });
assert.equal(byCode(pinterestTitle, 'description')?.status, 'ok',
  'pinterest over-long title does not warn on description');
const pinterestDescription = assessPlatformPublishReadiness({
  selection: 'pinterest',
  meta: { ...filledMeta, description: 'd'.repeat(801) },
  canvas: { width: 1080, height: 1920, durationSeconds: 30 },
  hasTimelineItems: true,
});
assert.equal(byCode(pinterestDescription, 'description')?.status, 'warn',
  'pinterest description over 800 warns on the description item');
assert.equal(byCode(pinterestDescription, 'hashtags')?.status, 'ok',
  'pinterest hashtags never warn on count');

// Telegram: no duration ceiling (file-size cap only), so seven
// items with no duration item — all-ready even at an hour long; a
// caption over the free-account 1024 warns on description; hashtag
// count never warns (no published cap).
const telegramReady = assessPlatformPublishReadiness({
  selection: 'telegram',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 3600 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.deepEqual(
  telegramReady.items.map((item) => item.code),
  ['timeline', 'shape', 'title', 'description', 'hashtags', 'cover', 'subtitles'],
  'telegram gets seven items in order, no duration item (null ceiling)',
);
assert.equal(byCode(telegramReady, 'duration'), undefined,
  'telegram has no duration item even at 3600s');
assert.equal(telegramReady.readyCount, 7);
assert.equal(telegramReady.totalCount, 7);
assert.equal(telegramReady.allReady, true);
assert.deepEqual(byCode(telegramReady, 'shape')?.params, { ratio: '9:16' });
assert.deepEqual(byCode(telegramReady, 'hashtags')?.params, { count: 2 });
const telegramCaption = assessPlatformPublishReadiness({
  selection: 'telegram',
  meta: { ...filledMeta, description: 'd'.repeat(1025) },
  canvas: { width: 1080, height: 1920, durationSeconds: 30 },
  hasTimelineItems: true,
});
assert.equal(byCode(telegramCaption, 'description')?.status, 'warn',
  'telegram caption over 1024 warns on the description item');
assert.equal(byCode(telegramCaption, 'hashtags')?.status, 'ok',
  'telegram hashtags never warn on count');

// Likee: 60s advisory ceiling; all-ready 8/8 at exactly 60s, 61s
// warns on duration, caption over the 2200 advisory warns on
// description, hashtag count never warns (no published cap).
const likeeReady = assessPlatformPublishReadiness({
  selection: 'likee',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 60 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.equal(likeeReady.readyCount, 8);
assert.equal(likeeReady.totalCount, 8);
assert.equal(likeeReady.allReady, true);
assert.deepEqual(byCode(likeeReady, 'duration')?.params, { max: 60 });
assert.deepEqual(byCode(likeeReady, 'shape')?.params, { ratio: '9:16' });
assert.deepEqual(byCode(likeeReady, 'hashtags')?.params, { count: 2 });
const likeeLong = assessPlatformPublishReadiness({
  selection: 'likee',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 61 },
  hasTimelineItems: true,
  hasSubtitles: true,
});
assert.equal(byCode(likeeLong, 'duration')?.status, 'warn',
  'likee at 61s warns on duration');
assert.equal(likeeLong.readyCount, 7);
const likeeCaption = assessPlatformPublishReadiness({
  selection: 'likee',
  meta: { ...filledMeta, description: 'd'.repeat(2201) },
  canvas: { width: 1080, height: 1920, durationSeconds: 30 },
  hasTimelineItems: true,
});
assert.equal(byCode(likeeCaption, 'description')?.status, 'warn',
  'likee caption over 2200 warns on the description item');
assert.equal(byCode(likeeCaption, 'hashtags')?.status, 'ok',
  'likee hashtags never warn on count');

// Generic / custom / unknown: no shape or duration items, but the
// timeline, text, and cover items still apply and can be all-ready.
for (const selection of ['generic', 'custom', 'not-a-platform', '', undefined, null, 42]) {
  const generic = assessPlatformPublishReadiness({
    selection,
    meta: filledMeta,
    canvas: { width: 1920, height: 1080, durationSeconds: 9999 },
    hasTimelineItems: true,
    hasSubtitles: true,
  });
  assert.deepEqual(
    generic.items.map((item) => item.code),
    ['timeline', 'title', 'description', 'hashtags', 'cover', 'subtitles'],
    `${String(selection)} selection has no shape/duration items`,
  );
  assert.equal(generic.totalCount, 6, `${String(selection)} generic total is six`);
  assert.equal(generic.allReady, true, `${String(selection)} can be all-ready`);
}
// Without subtitles even a generic all-filled checklist is not all-ready:
// captions absent is a real publish gap (advisory only, never blocks).
const noSubtitles = assessPlatformPublishReadiness({
  selection: 'generic',
  meta: filledMeta,
  canvas: { width: 1920, height: 1080, durationSeconds: 9999 },
  hasTimelineItems: true,
});
assert.equal(byCode(noSubtitles, 'subtitles')?.status, 'missing');
assert.equal(noSubtitles.readyCount, 5);
assert.equal(noSubtitles.totalCount, 6);
assert.equal(noSubtitles.allReady, false, 'allReady requires subtitles');

// Empty timeline: timeline and cover missing, text/shape unaffected.
const emptyTimeline = assessPlatformPublishReadiness({
  selection: 'youtube-shorts',
  meta: filledMeta,
  canvas: { width: 1080, height: 1920, durationSeconds: 60 },
  hasTimelineItems: false,
});
assert.equal(byCode(emptyTimeline, 'timeline')?.status, 'missing');
assert.equal(byCode(emptyTimeline, 'cover')?.status, 'missing');
assert.equal(emptyTimeline.readyCount, 5);
assert.equal(emptyTimeline.totalCount, 8);
assert.equal(emptyTimeline.allReady, false);

// Hostile inputs degrade instead of throwing.
for (const hostile of [
  null,
  undefined,
  {},
  { selection: 42, meta: null, canvas: null, hasTimelineItems: 'yes', hasSubtitles: 'yes' },
  {
    selection: 'youtube-shorts',
    meta: { title: 42, description: null, hashtags: ['#x'] },
    canvas: { width: Number.NaN, height: Number.NaN, durationSeconds: Number.NaN },
    hasTimelineItems: undefined,
  },
]) {
  const result = assessPlatformPublishReadiness(
    hostile as unknown as Parameters<typeof assessPlatformPublishReadiness>[0],
  );
  assert.ok(result.totalCount >= 6, 'hostile input still yields a checklist');
  assert.equal(byCode(result, 'subtitles')?.status, 'missing',
    'hostile input reports subtitles missing');
  assert.equal(
    result.readyCount,
    result.items.filter((item) => item.status === 'ok').length,
    'readyCount math holds for hostile input',
  );
  assert.equal(result.allReady, result.readyCount === result.totalCount);
}

// Every message key this module (or the issues it passes through) can
// produce, plus the dialog's summary keys, exists in EN and AR.
const summaryKeys = [
  '发布就绪清单（{ready}/{total}）',
  '全部就绪，可以导出了。',
  '还有项目未就绪（仅提醒，不阻止导出）。',
];
const producedKeys = new Set<string>(summaryKeys);
for (const result of [
  allReady, emptyMeta, blankMeta, longTitle, longCaption, manyTags,
  wrongShape, smallCanvas, longDuration, emptyTimeline,
]) {
  for (const item of result.items) producedKeys.add(item.messageKey);
}
for (const key of producedKeys) {
  assert.ok(key in enExportPanel, `EN exportPanel has readiness key: ${key}`);
  assert.ok(key in arExportPanel, `AR exportPanel has readiness key: ${key}`);
}

// Wiring guard: the export dialog derives readiness each render from
// the live preset/meta/canvas/timeline and renders the summary plus a
// compact marked list below the publish-pack footnote, without
// disabling anything (advisory only).
const tabs = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
for (const token of [
  "import { assessPlatformPublishReadiness } from './platformPublishReadiness';",
  'const publishReadiness = assessPlatformPublishReadiness({',
  'selection: presetId,',
  'meta: publishMeta,',
  'hasTimelineItems: state.items.length > 0,',
  'hasSubtitles,\n  });',
  "t('发布就绪清单（{ready}/{total}）'",
  'ready: publishReadiness.readyCount, total: publishReadiness.totalCount,',
  'publishReadiness.allReady',
  '{publishReadiness.items.map((item) => (',
  "{item.status === 'ok' ? '✓ ' : '! '}",
  '{t(item.messageKey, item.params)}',
]) {
  assert.ok(tabs.includes(token), `ExportDialogTabs wires ${token}`);
}
assert.ok(
  tabs.indexOf("t('发布包是文本文件") < tabs.indexOf("t('发布就绪清单（{ready}/{total}）'")
    && tabs.indexOf("t('发布就绪清单（{ready}/{total}）'") < tabs.indexOf("t('画质策略')"),
  'readiness checklist renders below the publish-pack footnote',
);
assert.ok(!tabs.includes('!publishReadiness.allReady'),
  'readiness never disables export/copy/download (advisory only)');

console.log('platformPublishReadiness.verify OK (all-ready incl. subtitles, missing text/subtitles, over-limit/shape/duration warns, generic without shape/duration, empty timeline, hostile inputs, EN/AR keys, dialog wiring)');
