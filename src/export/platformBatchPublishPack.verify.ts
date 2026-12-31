import assert from 'node:assert/strict';
import { buildBatchPublishPack } from './platformBatchPublishPack';

// Batch publish packs: one text file with every selected platform's
// pack, each section carrying only its own platform's meta.

const canvas = { width: 1080, height: 1920, durationSeconds: 45 };
const chapters = '00:00 البداية\n00:20 الجزء الثاني\n00:40 الخاتمة';
const metaByPreset = {
  tiktok: {
    title: 'عنوان تيك توك الخاص',
    description: 'وصف تيك توك',
    hashtags: '#مصري',
    pinnedComment: 'تعليق تيك توك المثبّت',
  },
  youtube: {
    title: 'عنوان يوتيوب الخاص',
    description: 'وصف يوتيوب',
    hashtags: '#تعليم',
    pinnedComment: 'تعليق يوتيوب المثبّت',
  },
};

// Empty / all-unknown selection -> null (caller disables the button).
assert.equal(buildBatchPublishPack({ base: 'proj', selected: [], canvas }), null);
assert.equal(
  buildBatchPublishPack({ base: 'proj', selected: ['nope', 42, null], canvas }),
  null,
  'unknown ids only -> null',
);

// Dedupe + PLATFORM_PRESETS order regardless of input order
// (tiktok comes before youtube in the preset list).
const pack = buildBatchPublishPack({
  base: 'proj',
  selected: ['youtube', 'tiktok', 'youtube', 'bogus', 'tiktok'],
  canvas,
  metaByPreset,
  hasSubtitles: true,
  chaptersText: chapters,
});
assert.ok(pack, 'valid selection builds a pack');
assert.deepEqual(pack.presetIds, ['tiktok', 'youtube'], 'deduped, preset order');
assert.equal(pack.filename, 'proj-publish-all.txt');

// Single BOM at the very start, none mid-file.
assert.ok(pack.content.startsWith('\uFEFF'), 'starts with BOM');
assert.equal(pack.content.indexOf('\uFEFF', 1), -1, 'no second BOM');

// Header: Arabic title, count, and every video filename listed.
const [header, ...sections] = pack.content.split('='.repeat(40));
assert.ok(header.includes('حزم النشر — كل المنصات المحددة'), 'header title');
assert.ok(header.includes('عدد المنصات: 2'), 'header count');
assert.ok(header.includes('- proj-tiktok.mp4'), 'header lists tiktok video');
assert.ok(header.includes('- proj-youtube.mp4'), 'header lists youtube video');
assert.equal(sections.length, 2, 'one section per platform');
const [tiktokSection, youtubeSection] = sections;

// Per-platform meta isolation: no title/pinned comment leaks across.
assert.ok(tiktokSection.includes('عنوان تيك توك الخاص'), 'tiktok title in its section');
assert.ok(!tiktokSection.includes('عنوان يوتيوب الخاص'), 'youtube title not in tiktok section');
assert.ok(youtubeSection.includes('عنوان يوتيوب الخاص'), 'youtube title in its section');
assert.ok(!youtubeSection.includes('عنوان تيك توك الخاص'), 'tiktok title not in youtube section');
assert.ok(tiktokSection.includes('تعليق تيك توك المثبّت'), 'tiktok pinned comment present');
assert.ok(!youtubeSection.includes('تعليق تيك توك المثبّت'), 'tiktok pinned comment isolated');
assert.ok(youtubeSection.includes('تعليق يوتيوب المثبّت'), 'youtube pinned comment present');

// Each section names its own video and cover files.
assert.ok(tiktokSection.includes('ملف الفيديو: proj-tiktok.mp4'), 'tiktok video line');
assert.ok(youtubeSection.includes('ملف الفيديو: proj-youtube.mp4'), 'youtube video line');
assert.ok(tiktokSection.includes('ملف الغلاف: proj-tiktok-cover'), 'tiktok cover line');
assert.ok(youtubeSection.includes('ملف الغلاف: proj-youtube-cover'), 'youtube cover line');

// Subtitles line in every section when reported, absent when not.
assert.ok(tiktokSection.includes('ملف الترجمة: proj-tiktok'), 'tiktok subtitles line');
assert.ok(youtubeSection.includes('ملف الترجمة: proj-youtube'), 'youtube subtitles line');
const noSubs = buildBatchPublishPack({
  base: 'proj', selected: ['tiktok', 'youtube'], canvas, metaByPreset,
});
assert.ok(noSubs && !noSubs.content.includes('ملف الترجمة:'), 'no subtitles line when none');

// Chapters only in the YouTube section.
assert.ok(youtubeSection.includes('00:00 البداية'), 'chapters in youtube section');
assert.ok(!tiktokSection.includes('00:00 البداية'), 'chapters not in tiktok section');
assert.ok(!header.includes('00:00 البداية'), 'chapters not in header');

// Filename never stacks a platform suffix already on the base.
const stacked = buildBatchPublishPack({
  base: 'proj-tiktok', selected: ['youtube'], canvas,
});
assert.ok(stacked, 'single platform still builds');
assert.equal(stacked.filename, 'proj-publish-all.txt', 'no -tiktok-publish-all stacking');
assert.ok(stacked.content.includes('ملف الفيديو: proj-youtube.mp4'), 'video name healed too');
const doubleStacked = buildBatchPublishPack({
  base: 'proj-tiktok-youtube', selected: ['tiktok'], canvas,
});
assert.equal(doubleStacked?.filename, 'proj-publish-all.txt', 'already-stacked base heals');

// Missing meta falls back to the pack placeholders, still one file.
const bare = buildBatchPublishPack({ base: 'proj', selected: ['tiktok'], canvas });
assert.ok(bare && bare.content.includes('[اكتب العنوان هنا]'), 'placeholder without meta');

console.log('platformBatchPublishPack.verify OK (empty/unknown null/dedupe+order/meta isolation/single BOM/header videos/subtitles per section/chapters youtube-only/no filename stacking)');
