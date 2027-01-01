import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLATFORM_PRESETS } from './platformPresets';
import {
  platformSubtitlesFilename,
  platformSubtitlesPlan,
} from './platformSubtitles';
import enExportPanel from '../i18n/dict/en/exportPanel';
import arExportPanel from '../i18n/dict/ar/exportPanel';

// Every known preset names the SRT '<base>-<presetId>.srt', next to the
// video/cover/publish pack for that platform.
for (const preset of PLATFORM_PRESETS) {
  assert.equal(
    platformSubtitlesFilename('my-short', preset.id),
    `my-short-${preset.id}.srt`,
    `${preset.id} subtitles name`,
  );
}
assert.equal(platformSubtitlesFilename('my-short', 'youtube'), 'my-short-youtube.srt');
assert.equal(platformSubtitlesFilename('my-short', 'youtube-shorts'),
  'my-short-youtube-shorts.srt');

// Generic / custom / unknown selections keep the plain '<base>.srt'.
for (const selection of ['generic', 'custom', 'not-a-platform', '', undefined, null, 42]) {
  assert.equal(
    platformSubtitlesFilename('my-short', selection),
    'my-short.srt',
    `${String(selection)} subtitles name`,
  );
}

// Empty base degrades like the sibling cover/pack names, never throws.
assert.equal(platformSubtitlesFilename('', 'generic'), '.srt');
assert.equal(platformSubtitlesFilename('', 'tiktok'), '-tiktok.srt');

// Re-exporting never stacks suffixes, and switching platforms replaces.
assert.equal(platformSubtitlesFilename('my-short-tiktok', 'tiktok'), 'my-short-tiktok.srt');
assert.equal(
  platformSubtitlesFilename('my-short-youtube-shorts', 'youtube'),
  'my-short-youtube.srt',
);
assert.equal(
  platformSubtitlesFilename('my-short-tiktok-tiktok', 'tiktok'),
  'my-short-tiktok.srt',
  'already-stacked name heals instead of growing',
);
// Unicode project names keep their stem intact.
assert.equal(platformSubtitlesFilename('فيديو-قصير', 'tiktok'), 'فيديو-قصير-tiktok.srt');

// Plan: cue count sanitized (floored, non-finite/negative/non-number
// → 0) and hasSubtitles follows the sanitized count.
assert.deepEqual(platformSubtitlesPlan('my-short', 'tiktok', 12), {
  filename: 'my-short-tiktok.srt', cueCount: 12, hasSubtitles: true,
});
assert.deepEqual(platformSubtitlesPlan('my-short', 'generic', 1), {
  filename: 'my-short.srt', cueCount: 1, hasSubtitles: true,
});
assert.equal(platformSubtitlesPlan('my-short', 'tiktok', 3.9).cueCount, 3,
  'cue count floored');
for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, '12', null, undefined, {}]) {
  const plan = platformSubtitlesPlan('my-short', 'tiktok', bad);
  assert.equal(plan.cueCount, 0, `${String(bad)} cue count sanitizes to 0`);
  assert.equal(plan.hasSubtitles, false, `${String(bad)} has no subtitles`);
  assert.equal(plan.filename, 'my-short-tiktok.srt');
}

// Hostile base/selection degrades instead of throwing.
for (const hostileBase of [null, undefined, 42, {}, []]) {
  assert.equal(
    platformSubtitlesFilename(hostileBase as unknown as string, 'tiktok'),
    '-tiktok.srt',
    `${String(hostileBase)} base degrades to empty stem`,
  );
  assert.equal(
    platformSubtitlesPlan(hostileBase as unknown as string, null, 5).hasSubtitles,
    true,
  );
}

// Wiring guard: the video tab threads the existing subtitles settings
// through VideoTab into VideoSettings, builds the SRT with the pure
// captionsToSrt/captionPages, downloads it (BOM, like the publish pack)
// from a third publish-actions button disabled without cues, and passes
// hasSubtitles into both the publish pack and the readiness checklist.
const tabs = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
for (const token of [
  "import { captionPages, captionsToSrt } from '../captions/exportCaptions';",
  "import { platformSubtitlesPlan } from './platformSubtitles';",
  'subtitles: ExportSubtitleSettings;',
  'getPlayhead, subtitles, batchQueue, batchRunning, batchSavedAt, onRunBatch, onCancelBatch, onClearBatchSummary }: VideoSettingsProps',
  'getPlayhead, subtitles, batchQueue, batchRunning, batchSavedAt, onRunBatch, onCancelBatch, onClearBatchSummary }: VideoTabProps',
  'getPlayhead={getPlayhead} subtitles={subtitles}',
  'captionsToSrt(subtitles.captions, state.items, state.fps)',
  'captionPages(subtitles.captions, state.items, state.fps).length',
  'const subtitlesPlan = platformSubtitlesPlan(base, presetId, subtitlesCueCount);',
  'const hasSubtitles = subtitlesPlan.hasSubtitles;',
  "new Blob(['\\uFEFF' + subtitlesSrt], { type: 'text/plain;charset=utf-8' })",
  'subtitlesPlan.filename',
  'onClick={downloadSubtitles}',
  'disabled={busy || !hasSubtitles}',
  "t('下载字幕文件 SRT')",
  "t('字幕文件 {filename}，共 {count} 条，可随视频一起上传。'",
  'filename: subtitlesPlan.filename, count: subtitlesPlan.cueCount,',
  "t('开启字幕后可在此下载 SRT 字幕文件。')",
  'platformPublishPack(base, presetId, video.codec, canvas, publishMeta, { hasSubtitles, chaptersText: youtubeChaptersText })',
  'hasSubtitles,\n  });',
]) {
  assert.ok(tabs.includes(token), `ExportDialogTabs wires ${token}`);
}
assert.ok(
  tabs.indexOf("t('复制发布文本')") < tabs.indexOf("t('下载字幕文件 SRT')"),
  'subtitles button sits after the copy-caption button',
);
assert.ok(
  tabs.indexOf("t('发布包是文本文件") < tabs.indexOf("t('字幕文件 {filename}")
    && tabs.indexOf("t('字幕文件 {filename}") < tabs.indexOf("t('发布就绪清单（{ready}/{total}）'"),
  'subtitles footnote sits between the publish-pack footnote and readiness',
);

// Every new message key exists in both EN and AR dicts.
for (const key of [
  '下载字幕文件 SRT',
  '字幕文件 {filename}，共 {count} 条，可随视频一起上传。',
  '开启字幕后可在此下载 SRT 字幕文件。',
  '字幕文件已就绪，可随视频一起上传。',
  '还没有字幕，先开启字幕再下载 SRT 文件。',
]) {
  assert.ok(key in enExportPanel, `EN exportPanel has subtitles key: ${key}`);
  assert.ok(key in arExportPanel, `AR exportPanel has subtitles key: ${key}`);
}

console.log(`platformSubtitles.verify OK (${PLATFORM_PRESETS.length} presets SRT name, generic/custom/unknown, no suffix stacking, cue-count sanitization, hostile inputs, EN/AR keys, dialog wiring)`);
