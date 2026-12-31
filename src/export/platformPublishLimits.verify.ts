import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLATFORM_PRESETS } from './platformPresets';
import {
  PLATFORM_PUBLISH_LIMITS,
  assessPlatformPublishLimits,
} from './platformPublishLimits';

// Every preset has a limits entry; the table is the documented advisory.
for (const preset of PLATFORM_PRESETS) {
  assert.ok(PLATFORM_PUBLISH_LIMITS[preset.id], `${preset.id} has publish limits`);
}
assert.deepEqual(PLATFORM_PUBLISH_LIMITS['youtube-shorts'],
  { titleMax: 100, descriptionMax: 5000, captionMax: null, hashtagMax: 60 });
assert.deepEqual(PLATFORM_PUBLISH_LIMITS.youtube,
  { titleMax: 100, descriptionMax: 5000, captionMax: null, hashtagMax: 60 });
assert.deepEqual(PLATFORM_PUBLISH_LIMITS['instagram-reels'],
  { titleMax: null, descriptionMax: null, captionMax: 2200, hashtagMax: 30 });
assert.deepEqual(PLATFORM_PUBLISH_LIMITS.tiktok,
  { titleMax: null, descriptionMax: null, captionMax: 2200, hashtagMax: null });
// Facebook's post-text ceiling is too large for a useful advisory: none.
assert.deepEqual(PLATFORM_PUBLISH_LIMITS['facebook-reels'],
  { titleMax: null, descriptionMax: null, captionMax: null, hashtagMax: null });
assert.deepEqual(PLATFORM_PUBLISH_LIMITS['facebook-feed'],
  { titleMax: null, descriptionMax: null, captionMax: null, hashtagMax: null });
// WhatsApp Status: one caption, conservative 1024 advisory, no hashtag
// system so no hashtag-count advisory.
assert.deepEqual(PLATFORM_PUBLISH_LIMITS['whatsapp-status'],
  { titleMax: null, descriptionMax: null, captionMax: 1024, hashtagMax: null });
// LinkedIn: one 3000-character post box; no published hashtag cap.
assert.deepEqual(PLATFORM_PUBLISH_LIMITS.linkedin,
  { titleMax: null, descriptionMax: null, captionMax: 3000, hashtagMax: null });
// Snapchat Spotlight: one 160-character description box (hashtags
// included); no officially published topic-count cap.
assert.deepEqual(PLATFORM_PUBLISH_LIMITS['snapchat-spotlight'],
  { titleMax: null, descriptionMax: null, captionMax: 160, hashtagMax: null });
// X: one 280-character post box (free account; Premium long posts
// allow 25,000); no set hashtag-count cap.
assert.deepEqual(PLATFORM_PUBLISH_LIMITS['x-video'],
  { titleMax: null, descriptionMax: null, captionMax: 280, hashtagMax: null });
// Threads: one 500-character post box; exactly one topic tag per
// post (extras are inert plain text), so hashtagMax is 1.
assert.deepEqual(PLATFORM_PUBLISH_LIMITS.threads,
  { titleMax: null, descriptionMax: null, captionMax: 500, hashtagMax: 1 });
// Kwai: one description box; no published caption ceiling, so the
// 2200 advisory mirrors the TikTok/Instagram caption box; no
// published hashtag-count cap.
assert.deepEqual(PLATFORM_PUBLISH_LIMITS.kwai,
  { titleMax: null, descriptionMax: null, captionMax: 2200, hashtagMax: null });
// Pinterest: separate title (100) and description (800) boxes per
// Pinterest's Pin specs; no published hashtag-count cap.
assert.deepEqual(PLATFORM_PUBLISH_LIMITS.pinterest,
  { titleMax: 100, descriptionMax: 800, captionMax: null, hashtagMax: null });
// Telegram: one media caption box, 1024 on a free account (4096
// Premium); hashtags clickable/searchable, no published count cap.
assert.deepEqual(PLATFORM_PUBLISH_LIMITS.telegram,
  { titleMax: null, descriptionMax: null, captionMax: 1024, hashtagMax: null });
// Likee: one description box; no published caption ceiling, so the
// 2200 advisory mirrors the TikTok/Instagram caption box (like
// Kwai); no published hashtag-count cap.
assert.deepEqual(PLATFORM_PUBLISH_LIMITS.likee,
  { titleMax: null, descriptionMax: null, captionMax: 2200, hashtagMax: null });

// Generic / custom / unknown selections never warn, however long the text.
const longMeta = {
  title: 't'.repeat(200),
  description: 'd'.repeat(2000),
  hashtags: Array.from({ length: 40 }, (_, i) => `#tag${i}`).join(' '),
};
for (const selection of ['generic', 'custom', 'not-a-platform', '', undefined, null, 42]) {
  assert.deepEqual(assessPlatformPublishLimits(selection, longMeta), [],
    `${String(selection)} selection has no publish-limit warnings`);
}
// Facebook presets warn about nothing either, even at the field caps.
for (const selection of ['facebook-reels', 'facebook-feed']) {
  assert.deepEqual(assessPlatformPublishLimits(selection, longMeta), [],
    `${selection} has no publish-limit advisory`);
}
// Empty meta warns about nothing on any preset.
for (const preset of PLATFORM_PRESETS) {
  assert.deepEqual(assessPlatformPublishLimits(preset.id, {}), [],
    `${preset.id} empty meta`);
  assert.deepEqual(assessPlatformPublishLimits(preset.id, null), [],
    `${preset.id} null meta`);
}

// YouTube title: exactly 100 passes, 101 flags with actual/limit/params.
assert.deepEqual(
  assessPlatformPublishLimits('youtube', { title: 'a'.repeat(100) }), [],
  'title exactly at the 100 limit passes',
);
const [titleIssue] = assessPlatformPublishLimits('youtube-shorts', { title: 'a'.repeat(101) });
assert.equal(titleIssue?.code, 'title_too_long');
assert.equal(titleIssue?.field, 'title');
assert.equal(titleIssue?.actual, 101);
assert.equal(titleIssue?.limit, 100);
assert.deepEqual(titleIssue?.params, { actual: 101, limit: 100 });
assert.ok(titleIssue?.messageKey.includes('{actual}'), 'title message key has placeholders');
// Emoji count once (code points), so 100 emoji still pass the title limit.
assert.deepEqual(
  assessPlatformPublishLimits('youtube', { title: '🎬'.repeat(100) }), [],
  'emoji count as one character each',
);

// Caption-only platforms measure the whole copied caption (title +
// description + platform tag), not any single field: a 189-char title
// plus a 2000-char description plus '\n\n#TikTok' lands exactly on
// 2200 and passes; one more title character flags the caption.
const atCaptionLimit = { title: 't'.repeat(189), description: 'd'.repeat(2000) };
assert.deepEqual(assessPlatformPublishLimits('tiktok', atCaptionLimit), [],
  'caption exactly at the 2200 limit passes');
const [captionIssue] = assessPlatformPublishLimits('tiktok',
  { title: 't'.repeat(190), description: 'd'.repeat(2000) });
assert.equal(captionIssue?.code, 'caption_too_long');
assert.equal(captionIssue?.field, 'caption');
assert.equal(captionIssue?.actual, 2201);
assert.equal(captionIssue?.limit, 2200);
// No per-field title warning on a caption platform, however long the
// title field alone is, while the combined caption stays under.
assert.deepEqual(
  assessPlatformPublishLimits('instagram-reels', { title: 't'.repeat(200) }), [],
  'caption platforms have no separate title limit',
);
// Instagram's combined caption flags the same way as TikTok's.
const [reelsCaptionIssue] = assessPlatformPublishLimits('instagram-reels', longMeta);
assert.equal(reelsCaptionIssue?.code, 'caption_too_long');
assert.equal(reelsCaptionIssue?.limit, 2200);

// Instagram hashtags: the copied caption includes the platform tag, so
// 29 typed tags + #Reels = 30 passes and 30 typed tags flags at 31.
const tags = (count: number) =>
  Array.from({ length: count }, (_, i) => `#t${i}`).join(' ');
assert.deepEqual(
  assessPlatformPublishLimits('instagram-reels', { hashtags: tags(29) }), [],
  '29 typed hashtags + #Reels is exactly the 30 limit',
);
const hashtagIssues = assessPlatformPublishLimits('instagram-reels', { hashtags: tags(30) });
assert.equal(hashtagIssues.length, 1);
assert.equal(hashtagIssues[0]?.code, 'too_many_hashtags');
assert.equal(hashtagIssues[0]?.field, 'hashtags');
assert.equal(hashtagIssues[0]?.actual, 31);
assert.equal(hashtagIssues[0]?.limit, 30);
// Inline hashtags in the description count toward the caption total.
const inlineIssues = assessPlatformPublishLimits('instagram-reels',
  { description: tags(30), hashtags: '#extra' });
assert.ok(inlineIssues.some((entry) => entry.code === 'too_many_hashtags'
  && entry.actual === 32), 'inline description hashtags count (30 + #extra + #Reels)');
// TikTok has no hashtag-count advisory.
assert.deepEqual(
  assessPlatformPublishLimits('tiktok', { hashtags: tags(50) }), [],
  'TikTok hashtag count is not advised',
);

// YouTube hashtags: 60 passes, 61 flags (past 60 YouTube ignores all).
assert.deepEqual(
  assessPlatformPublishLimits('youtube', { hashtags: tags(60) }), [],
  '60 YouTube hashtags pass',
);
const [youtubeTagIssue] = assessPlatformPublishLimits('youtube', { hashtags: tags(61) });
assert.equal(youtubeTagIssue?.code, 'too_many_hashtags');
assert.equal(youtubeTagIssue?.actual, 61);
assert.equal(youtubeTagIssue?.limit, 60);

// WhatsApp Status caption: the whole copied caption (title +
// description + the user's own tags, no platform tag appended) is
// measured — exactly 1024 passes, one more character flags. No
// separate title/description warning, and no hashtag-count warning
// however many tags are typed (there is no hashtag system to break).
assert.deepEqual(
  assessPlatformPublishLimits('whatsapp-status', { description: 'd'.repeat(1024) }), [],
  'WhatsApp caption exactly at the 1024 advisory passes',
);
const [waCaptionIssue] = assessPlatformPublishLimits('whatsapp-status',
  { description: 'd'.repeat(1025) });
assert.equal(waCaptionIssue?.code, 'caption_too_long');
assert.equal(waCaptionIssue?.field, 'caption');
assert.equal(waCaptionIssue?.actual, 1025);
assert.equal(waCaptionIssue?.limit, 1024);
// Title and description combine into the one caption: 200 + 2 + 823.
assert.deepEqual(
  assessPlatformPublishLimits('whatsapp-status',
    { title: 't'.repeat(200), description: 'd'.repeat(822) }), [],
  'WhatsApp title+description at exactly 1024 combined passes',
);
assert.equal(
  assessPlatformPublishLimits('whatsapp-status',
    { title: 't'.repeat(200), description: 'd'.repeat(823) })[0]?.code,
  'caption_too_long',
  'WhatsApp combined caption over 1024 flags',
);
assert.deepEqual(
  assessPlatformPublishLimits('whatsapp-status', { hashtags: tags(50) }), [],
  'WhatsApp hashtag count is not advised',
);

// LinkedIn post text: the whole copied caption (title + description
// + the user's own tags, no platform tag appended) is measured —
// exactly 3000 passes, one more character flags. No hashtag-count
// warning however many tags are typed (no published cap).
assert.deepEqual(
  assessPlatformPublishLimits('linkedin', { description: 'd'.repeat(3000) }), [],
  'LinkedIn caption exactly at the 3000 limit passes',
);
const [liCaptionIssue] = assessPlatformPublishLimits('linkedin',
  { description: 'd'.repeat(3001) });
assert.equal(liCaptionIssue?.code, 'caption_too_long');
assert.equal(liCaptionIssue?.field, 'caption');
assert.equal(liCaptionIssue?.actual, 3001);
assert.equal(liCaptionIssue?.limit, 3000);
// Title and description combine into the one post: 200 + 2 + 2798.
assert.deepEqual(
  assessPlatformPublishLimits('linkedin',
    { title: 't'.repeat(200), description: 'd'.repeat(2798) }), [],
  'LinkedIn title+description at exactly 3000 combined passes',
);
assert.equal(
  assessPlatformPublishLimits('linkedin',
    { title: 't'.repeat(200), description: 'd'.repeat(2799) })[0]?.code,
  'caption_too_long',
  'LinkedIn combined caption over 3000 flags',
);
assert.deepEqual(
  assessPlatformPublishLimits('linkedin', { hashtags: tags(50) }), [],
  'LinkedIn hashtag count is not advised',
);

// Snapchat Spotlight description: the whole copied caption (title +
// description + the user's own tags, no platform tag appended) is
// measured against the tight 160 ceiling — exactly 160 passes, one
// more character flags. Topic count itself is not advised: 40 short
// tags inside the ceiling warn about nothing.
assert.deepEqual(
  assessPlatformPublishLimits('snapchat-spotlight', { description: 'd'.repeat(160) }), [],
  'Snapchat Spotlight caption exactly at the 160 limit passes',
);
const [snapCaptionIssue] = assessPlatformPublishLimits('snapchat-spotlight',
  { description: 'd'.repeat(161) });
assert.equal(snapCaptionIssue?.code, 'caption_too_long');
assert.equal(snapCaptionIssue?.field, 'caption');
assert.equal(snapCaptionIssue?.actual, 161);
assert.equal(snapCaptionIssue?.limit, 160);
// Title and description combine into the one description: 60 + 2 + 98.
assert.deepEqual(
  assessPlatformPublishLimits('snapchat-spotlight',
    { title: 't'.repeat(60), description: 'd'.repeat(98) }), [],
  'Snapchat Spotlight title+description at exactly 160 combined passes',
);
assert.equal(
  assessPlatformPublishLimits('snapchat-spotlight',
    { title: 't'.repeat(60), description: 'd'.repeat(99) })[0]?.code,
  'caption_too_long',
  'Snapchat Spotlight combined caption over 160 flags',
);
assert.deepEqual(
  assessPlatformPublishLimits('snapchat-spotlight',
    { hashtags: Array.from({ length: 40 }, () => '#a').join(' ') }), [],
  'Snapchat Spotlight topic count is not advised',
);

// X post: the whole copied caption (title + description + the
// user's own tags, no platform tag appended) is measured against
// the 280 free-account ceiling — exactly 280 passes, one more
// character flags. Hashtag count itself is not advised: 80 short
// tags inside the ceiling warn about nothing.
assert.deepEqual(
  assessPlatformPublishLimits('x-video', { description: 'd'.repeat(280) }), [],
  'X caption exactly at the 280 limit passes',
);
const [xCaptionIssue] = assessPlatformPublishLimits('x-video',
  { description: 'd'.repeat(281) });
assert.equal(xCaptionIssue?.code, 'caption_too_long');
assert.equal(xCaptionIssue?.field, 'caption');
assert.equal(xCaptionIssue?.actual, 281);
assert.equal(xCaptionIssue?.limit, 280);
// Title and description combine into the one post: 100 + 2 + 178.
assert.deepEqual(
  assessPlatformPublishLimits('x-video',
    { title: 't'.repeat(100), description: 'd'.repeat(178) }), [],
  'X title+description at exactly 280 combined passes',
);
assert.equal(
  assessPlatformPublishLimits('x-video',
    { title: 't'.repeat(100), description: 'd'.repeat(179) })[0]?.code,
  'caption_too_long',
  'X combined caption over 280 flags',
);
assert.deepEqual(
  assessPlatformPublishLimits('x-video',
    { hashtags: Array.from({ length: 80 }, () => '#a').join(' ') }), [],
  'X hashtag count is not advised',
);

// Threads post: the whole copied caption (title + description + the
// user's own tag, no platform tag appended) is measured against
// the 500 ceiling — exactly 500 passes, one more character flags.
// Topic-tag count IS advised, distinctively: one tag is the whole
// allowance, a second flags too_many_hashtags (extras are inert).
assert.deepEqual(
  assessPlatformPublishLimits('threads', { description: 'd'.repeat(500) }), [],
  'Threads caption exactly at the 500 limit passes',
);
const [threadsCaptionIssue] = assessPlatformPublishLimits('threads',
  { description: 'd'.repeat(501) });
assert.equal(threadsCaptionIssue?.code, 'caption_too_long');
assert.equal(threadsCaptionIssue?.field, 'caption');
assert.equal(threadsCaptionIssue?.actual, 501);
assert.equal(threadsCaptionIssue?.limit, 500);
// Title and description combine into the one post: 200 + 2 + 298.
assert.deepEqual(
  assessPlatformPublishLimits('threads',
    { title: 't'.repeat(200), description: 'd'.repeat(298) }), [],
  'Threads title+description at exactly 500 combined passes',
);
assert.equal(
  assessPlatformPublishLimits('threads',
    { title: 't'.repeat(200), description: 'd'.repeat(299) })[0]?.code,
  'caption_too_long',
  'Threads combined caption over 500 flags',
);
assert.deepEqual(
  assessPlatformPublishLimits('threads', { hashtags: '#ai' }), [],
  'Threads single topic tag passes',
);
const [threadsTagIssue] = assessPlatformPublishLimits('threads',
  { hashtags: '#ai #video' });
assert.equal(threadsTagIssue?.code, 'too_many_hashtags');
assert.equal(threadsTagIssue?.field, 'hashtags');
assert.equal(threadsTagIssue?.actual, 2);
assert.equal(threadsTagIssue?.limit, 1);
// An inline tag in the description counts toward the single slot too.
assert.equal(
  assessPlatformPublishLimits('threads',
    { description: 'نص #داخلي', hashtags: '#ai' })[0]?.code,
  'too_many_hashtags',
  'Threads inline tag plus typed tag exceeds the one topic slot',
);

// Kwai description: the whole copied caption (title + description +
// the user's own tags, no platform tag appended) is measured
// against the 2200 advisory — exactly 2200 passes, one more flags.
// Hashtag count is not advised (no published cap).
assert.deepEqual(
  assessPlatformPublishLimits('kwai', { description: 'd'.repeat(2200) }), [],
  'Kwai caption exactly at the 2200 advisory passes',
);
const [kwaiCaptionIssue] = assessPlatformPublishLimits('kwai',
  { description: 'd'.repeat(2201) });
assert.equal(kwaiCaptionIssue?.code, 'caption_too_long');
assert.equal(kwaiCaptionIssue?.field, 'caption');
assert.equal(kwaiCaptionIssue?.actual, 2201);
assert.equal(kwaiCaptionIssue?.limit, 2200);
// Title and description combine into the one box: 200 + 2 + 1998.
assert.deepEqual(
  assessPlatformPublishLimits('kwai',
    { title: 't'.repeat(200), description: 'd'.repeat(1998) }), [],
  'Kwai title+description at exactly 2200 combined passes',
);
assert.equal(
  assessPlatformPublishLimits('kwai',
    { title: 't'.repeat(200), description: 'd'.repeat(1999) })[0]?.code,
  'caption_too_long',
  'Kwai combined caption over 2200 flags',
);
assert.deepEqual(
  assessPlatformPublishLimits('kwai',
    { hashtags: Array.from({ length: 40 }, (_, i) => `#tag${i}`).join(' ') }), [],
  'Kwai hashtag count is not advised',
);

// Pinterest: title and description are separate boxes, each checked
// alone (the hashtag line lands in the description). Exactly at a
// limit passes; one character over flags. Hashtag count is not
// advised (no published cap; tags count as plain search words).
assert.deepEqual(
  assessPlatformPublishLimits('pinterest', { title: 't'.repeat(100) }), [],
  'Pinterest title exactly at 100 passes',
);
const [pinterestTitleIssue] = assessPlatformPublishLimits('pinterest',
  { title: 't'.repeat(101) });
assert.equal(pinterestTitleIssue?.code, 'title_too_long');
assert.equal(pinterestTitleIssue?.field, 'title');
assert.equal(pinterestTitleIssue?.actual, 101);
assert.equal(pinterestTitleIssue?.limit, 100);
assert.deepEqual(
  assessPlatformPublishLimits('pinterest', { description: 'd'.repeat(800) }), [],
  'Pinterest description exactly at 800 passes',
);
const [pinterestDescriptionIssue] = assessPlatformPublishLimits('pinterest',
  { description: 'd'.repeat(801) });
assert.equal(pinterestDescriptionIssue?.code, 'description_too_long');
assert.equal(pinterestDescriptionIssue?.field, 'description');
assert.equal(pinterestDescriptionIssue?.actual, 801);
assert.equal(pinterestDescriptionIssue?.limit, 800);
// The appended hashtag line counts toward the description box:
// 795 + 2 (blank line) + 3 ('#ai') = exactly 800 passes, 796 flags.
assert.deepEqual(
  assessPlatformPublishLimits('pinterest',
    { description: 'd'.repeat(795), hashtags: '#ai' }), [],
  'Pinterest description + hashtag line at exactly 800 passes',
);
assert.equal(
  assessPlatformPublishLimits('pinterest',
    { description: 'd'.repeat(796), hashtags: '#ai' })[0]?.code,
  'description_too_long',
  'Pinterest description + hashtag line over 800 flags',
);
// Title length never leaks into the description check, and a long
// description never flags the title: the boxes are independent.
assert.deepEqual(
  assessPlatformPublishLimits('pinterest',
    { title: 't'.repeat(100), description: 'd'.repeat(800) }), [],
  'Pinterest title and description both at their limits pass together',
);
assert.deepEqual(
  assessPlatformPublishLimits('pinterest',
    { hashtags: Array.from({ length: 40 }, (_, i) => `#tag${i}`).join(' ') }), [],
  'Pinterest hashtag count is not advised',
);

// Telegram caption: the whole copied caption (title + description +
// the user's own tags, no platform tag appended) is measured
// against the free-account 1024 ceiling — exactly 1024 passes, one
// more flags. Hashtag count is not advised (no published cap).
assert.deepEqual(
  assessPlatformPublishLimits('telegram', { description: 'd'.repeat(1024) }), [],
  'Telegram caption exactly at the 1024 free ceiling passes',
);
const [telegramCaptionIssue] = assessPlatformPublishLimits('telegram',
  { description: 'd'.repeat(1025) });
assert.equal(telegramCaptionIssue?.code, 'caption_too_long');
assert.equal(telegramCaptionIssue?.field, 'caption');
assert.equal(telegramCaptionIssue?.actual, 1025);
assert.equal(telegramCaptionIssue?.limit, 1024);
// The appended hashtag line counts toward the caption box:
// 1019 + 2 (blank line) + 3 ('#ai') = exactly 1024 passes, 1020 flags.
assert.deepEqual(
  assessPlatformPublishLimits('telegram',
    { description: 'd'.repeat(1019), hashtags: '#ai' }), [],
  'Telegram caption + hashtag line at exactly 1024 passes',
);
assert.equal(
  assessPlatformPublishLimits('telegram',
    { description: 'd'.repeat(1020), hashtags: '#ai' })[0]?.code,
  'caption_too_long',
  'Telegram caption + hashtag line over 1024 flags',
);
// Title and description combine into the one box: 200 + 2 + 822.
assert.deepEqual(
  assessPlatformPublishLimits('telegram',
    { title: 't'.repeat(200), description: 'd'.repeat(822) }), [],
  'Telegram title+description at exactly 1024 combined passes',
);
assert.equal(
  assessPlatformPublishLimits('telegram',
    { title: 't'.repeat(200), description: 'd'.repeat(823) })[0]?.code,
  'caption_too_long',
  'Telegram combined caption over 1024 flags',
);
assert.deepEqual(
  assessPlatformPublishLimits('telegram',
    { hashtags: Array.from({ length: 40 }, (_, i) => `#tag${i}`).join(' ') }), [],
  'Telegram hashtag count is not advised',
);

assert.deepEqual(
  assessPlatformPublishLimits('likee', { description: 'd'.repeat(2200) }), [],
  'Likee caption at exactly 2200 passes',
);
const [likeeCaptionIssue] = assessPlatformPublishLimits('likee',
  { description: 'd'.repeat(2201) });
assert.equal(likeeCaptionIssue?.code, 'caption_too_long');
assert.equal(likeeCaptionIssue?.field, 'caption');
assert.equal(likeeCaptionIssue?.actual, 2201);
assert.equal(likeeCaptionIssue?.limit, 2200);
assert.deepEqual(
  assessPlatformPublishLimits('likee',
    { description: 'd'.repeat(2195), hashtags: '#ai' }), [],
  'Likee caption + hashtag line at exactly 2200 passes',
);
assert.equal(
  assessPlatformPublishLimits('likee',
    { description: 'd'.repeat(2196), hashtags: '#ai' })[0]?.code,
  'caption_too_long',
  'Likee caption + hashtag line over 2200 flags',
);
// Title and description combine into the one box: 200 + 2 + 1998.
assert.deepEqual(
  assessPlatformPublishLimits('likee',
    { title: 't'.repeat(200), description: 'd'.repeat(1998) }), [],
  'Likee title+description at exactly 2200 combined passes',
);
assert.equal(
  assessPlatformPublishLimits('likee',
    { title: 't'.repeat(200), description: 'd'.repeat(1999) })[0]?.code,
  'caption_too_long',
  'Likee combined caption over 2200 flags',
);
assert.deepEqual(
  assessPlatformPublishLimits('likee',
    { hashtags: Array.from({ length: 40 }, (_, i) => `#tag${i}`).join(' ') }), [],
  'Likee hashtag count is not advised',
);

// Wiring guard: the export dialog assesses the live meta against the
// selected preset and renders each issue through t() near the fields,
// without disabling export/copy/download (advisory only).
const tabs = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
for (const token of [
  "import { assessPlatformPublishLimits } from './platformPublishLimits';",
  'assessPlatformPublishLimits(presetId, publishMeta)',
  '{publishLimitIssues.map((issue) => (',
  '{t(issue.messageKey, issue.params)}',
]) {
  assert.ok(tabs.includes(token), `ExportDialogTabs wires ${token}`);
}
assert.ok(
  tabs.indexOf("t('发布标签')") < tabs.indexOf('{publishLimitIssues.map((issue) => (')
    && tabs.indexOf('{publishLimitIssues.map((issue) => (') < tabs.indexOf("t('下载发布包')"),
  'limit warnings render between the hashtag field and the publish actions',
);

console.log('platformPublishLimits.verify OK (per-preset limits, caption-combined mapping, hashtag counts incl. platform tag, generic/Facebook silent, at-limit passes)');
