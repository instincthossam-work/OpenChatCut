import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildYoutubeChapters,
  formatChapterTimestamp,
} from './platformChapters';
import { platformPublishPack } from './platformPublishPack';
import enExportPanel from '../i18n/dict/en/exportPanel';
import arExportPanel from '../i18n/dict/ar/exportPanel';

const clip = (
  name: string,
  startFrame: number,
  durationInFrames: number,
  kind = 'video',
) => ({ name, startFrame, durationInFrames, kind });

// Valid: 3 scenes >=10s each at 30fps, first forced to 00:00 even
// though the first clip starts at 5s.
const valid = buildYoutubeChapters([
  clip('المقدمة', 150, 450),
  clip('الشرح', 600, 900),
  clip('الخاتمة', 1500, 600),
], 30);
assert.equal(valid.valid, true, 'three long scenes are valid');
assert.deepEqual(valid.issues, []);
assert.equal(valid.text, '00:00 المقدمة\n00:20 الشرح\n00:50 الخاتمة');
assert.equal(valid.chapters[0].startSeconds, 0, 'first chapter forced to 0');
assert.equal(valid.chapters[2].durationSeconds, 20, 'last chapter runs to clip end');

// Exactly 10s chapters pass; hour-plus timestamps use H:MM:SS.
const exact = buildYoutubeChapters([
  clip('A', 0, 300), clip('B', 300, 300), clip('C', 600, 300),
], 30);
assert.equal(exact.valid, true, 'exactly-10s chapters are valid');
assert.equal(formatChapterTimestamp(0), '00:00');
assert.equal(formatChapterTimestamp(65), '01:05');
assert.equal(formatChapterTimestamp(3725), '1:02:05');
const long = buildYoutubeChapters([
  clip('A', 0, 30 * 3600), clip('B', 30 * 3600, 600), clip('C', 30 * 3600 + 600, 600),
], 30);
assert.ok(long.text.includes('1:00:00 B'), 'hour timestamp format');

// Too few chapters: invalid, no copyable text, Arabic-ready issue.
for (const items of [[], [clip('A', 0, 900)], [clip('A', 0, 900), clip('B', 900, 900)]]) {
  const plan = buildYoutubeChapters(items, 30);
  assert.equal(plan.valid, false, `${items.length} scenes invalid`);
  assert.equal(plan.text, '', 'invalid plan has no text');
  assert.equal(plan.issues[0].code, 'too_few_chapters');
  assert.equal(plan.issues[0].params.count, items.length);
}

// A short middle chapter is named in the issue; text stays empty.
const short = buildYoutubeChapters([
  clip('A', 0, 900), clip('قصير', 900, 150), clip('C', 1050, 900),
], 30);
assert.equal(short.valid, false, '5s chapter invalid');
assert.equal(short.text, '');
const shortIssue = short.issues.find((issue) => issue.code === 'chapter_too_short');
assert.ok(shortIssue, 'too-short issue present');
assert.equal(shortIssue.params.title, 'قصير');
assert.equal(shortIssue.params.seconds, 5);

// Audio / text overlays are not scenes; same-second clips collapse
// (longest names the chapter); blank names use the fallback.
const mixed = buildYoutubeChapters([
  clip('موسيقى', 0, 3000, 'audio'),
  clip('عنوان', 0, 300, 'text'),
  clip('قصير الاسم', 0, 600),
  clip('المشهد الأول', 0, 900),
  clip('', 900, 900, 'image'),
  clip('  مشهد   أخير  ', 1800, 900, 'motion-graphic'),
], 30);
assert.equal(mixed.valid, true, 'mixed kinds still yield 3 scenes');
assert.equal(mixed.text, '00:00 المشهد الأول\n00:30 مشهد 2\n01:00 مشهد أخير');
const localized = buildYoutubeChapters(
  [clip('', 0, 900), clip('B', 900, 900), clip('C', 1800, 900)],
  30,
  { fallbackTitle: (index) => `Scene ${index + 1}` },
);
assert.ok(localized.text.startsWith('00:00 Scene 1'), 'fallback title is caller-localized');

// Hostile input degrades instead of throwing.
for (const hostile of [null, undefined, 42, 'x', [null, 7, {}, { kind: 'video' }]]) {
  const plan = buildYoutubeChapters(hostile, Number.NaN);
  assert.equal(plan.valid, false);
  assert.equal(plan.text, '');
}
assert.equal(
  buildYoutubeChapters(
    [clip('A', 0, 300), clip('B', 300, 300), clip('C', 600, 300)], 'fast',
  ).valid,
  true,
  'hostile fps falls back to 30',
);

// Publish pack: valid chapters append after hashtags; absent/empty/
// hostile chaptersText leaves the pack byte-identical.
const canvas = { width: 1920, height: 1080, durationSeconds: 70 };
const plain = platformPublishPack('vid', 'youtube', 'h264', canvas, null, { hasSubtitles: false });
assert.equal(plain.chaptersText, null);
const withChapters = platformPublishPack('vid', 'youtube', 'h264', canvas, null, {
  hasSubtitles: false, chaptersText: valid.text,
});
assert.equal(withChapters.chaptersText, valid.text);
assert.ok(withChapters.content.includes(
  `فصول يوتيوب (انسخها في الوصف):\n${valid.text}`,
), 'pack carries the chapters section');
assert.ok(
  withChapters.content.indexOf('الهاشتاجات:') < withChapters.content.indexOf('فصول يوتيوب'),
  'chapters section sits after hashtags',
);
for (const bad of [undefined, '', '   ', 42 as unknown as string]) {
  const pack = platformPublishPack('vid', 'youtube', 'h264', canvas, null, {
    hasSubtitles: false, chaptersText: bad,
  });
  assert.equal(pack.content, plain.content, 'no chapters → byte-identical pack');
  assert.equal(pack.chaptersText, null);
}

// Wiring guard: dialog derives chapters from timeline scenes, gates
// copy/pack on validity + the youtube preset, and renders warnings.
const tabs = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
for (const token of [
  "import { buildYoutubeChapters } from './platformChapters';",
  'const chaptersPlan = buildYoutubeChapters(state.items, state.fps, {',
  "fallbackTitle: (index) => t('场景 {n}', { n: index + 1 }),",
  "const youtubeChaptersText = presetId === 'youtube' && chaptersPlan.valid",
  'platformPublishPack(base, presetId, video.codec, canvas, publishMeta, { hasSubtitles, chaptersText: youtubeChaptersText })',
  "presetId === 'youtube' && (",
  "t('复制 YouTube 章节')",
  'disabled={busy || !chaptersPlan.valid}',
  "t('章节从时间线片段生成，第一章固定为 00:00。')",
  "t('已生成 {count} 个章节，复制后粘贴到 YouTube 描述即可。'",
  'count: chaptersPlan.chapters.length,',
  'chaptersPlan.issues.map((issue, index)',
  "t('章节已复制')",
  "t('复制章节失败，请手动复制')",
]) {
  assert.ok(tabs.includes(token), `ExportDialogTabs wires ${token}`);
}
assert.ok(
  tabs.indexOf("t('开启字幕后可在此下载 SRT 字幕文件。')") < tabs.indexOf("t('复制 YouTube 章节')")
    && tabs.indexOf("t('复制 YouTube 章节')") < tabs.indexOf("t('发布就绪清单（{ready}/{total}）'"),
  'chapters block sits between subtitles footnote and readiness',
);

// Every new message key exists in both EN and AR dicts (zh is the key).
for (const key of [
  'YouTube 章节',
  '复制 YouTube 章节',
  '章节从时间线片段生成，第一章固定为 00:00。',
  '已生成 {count} 个章节，复制后粘贴到 YouTube 描述即可。',
  '章节已复制',
  '复制章节失败，请手动复制',
  'YouTube 章节至少需要 3 个，当前只有 {count} 个。',
  '章节「{title}」只有 {seconds} 秒，YouTube 要求每章至少 10 秒。',
  // '场景 {n}' fallback title reuses the existing studio dict key.
]) {
  assert.ok(key in enExportPanel, `EN exportPanel has chapters key: ${key}`);
  assert.ok(key in arExportPanel, `AR exportPanel has chapters key: ${key}`);
}

console.log('platformChapters.verify OK (valid/invalid chapters, 00:00 forced, >=3 and >=10s rules, scene kinds, same-second collapse, hostile inputs, pack inclusion + byte-identical, EN/AR keys, dialog wiring)');
