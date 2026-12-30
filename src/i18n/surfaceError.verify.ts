// Caption-translation / scene-detection / review / JianYing surface errors
// display localized: every key the mapper can emit exists in EN + AR, real
// server/engine templates map to Arabic, unknown text collapses to the
// caller's generic key in ar/en but stays verbatim in zh (and verbatim
// without a generic key, for JianYing warnings), already-Arabic passes
// through, and every wired display point still routes through
// displaySurfaceError.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { displaySurfaceError, SURFACE_ERROR_KEYS } from './surfaceError';
import { EN } from './dict/en';
import { AR } from './dict/ar';

const CJK = /[\u3400-\u9fff]/;
const ARABIC = /[\u0600-\u06ff]/;
for (const key of SURFACE_ERROR_KEYS) {
  assert.ok(key in EN, `surface error missing EN translation: ${key}`);
  assert.ok(key in AR, `surface error missing AR translation: ${key}`);
  assert.ok(!CJK.test(EN[key]!), `EN not clean for: ${key}`);
  assert.ok(!CJK.test(AR[key]!), `AR not clean for: ${key}`);
  assert.ok(ARABIC.test(AR[key]!), `AR has no Arabic for: ${key}`);
}
assert.ok('场景检测失败' in EN && '场景检测失败' in AR, 'scene generic key missing');

const makeT = (dict: Record<string, string>) =>
  (key: string, params?: Record<string, string | number>) =>
    (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`));
const tAr = makeT(AR);
const tEn = makeT(EN);
const tZh = makeT({});

const samples: Array<[string, string]> = [
  ['translation did not return a list', '字幕翻译失败'],
  ['scene detection request failed (500)', '场景检测失败'],
  ['ffprobe duration failed', '场景检测失败'],
  ['no frame extracted', '场景检测失败'],
  ['timeMs must be a non-negative number', '场景检测失败'],
  ['scene detection job not found: job-7', '场景检测失败'],
  ['unsupported scene detection route', '场景检测失败'],
  ['src must be /media/uploads/<safe-name>', '场景检测失败'],
  ['media not found: clip.mp4', '场景检测失败'],
  ['timeline has no video clips to export', '剪映草稿导出失败'],
  ['media files not found locally: a.mp4, b.mp3', '剪映草稿导出失败'],
  ['invalid draft name', '剪映草稿导出失败'],
  ['capcut-cli init failed', '剪映草稿导出失败'],
  ['invalid editor bridge credential', '剪映草稿导出失败'],
  ['editor bridge writes require JSON', '剪映草稿导出失败'],
  ['Failed to fetch', '评论加载失败'],
  // Editor boundary / music / background removal / preview proxy
  ['Failed to fetch dynamically imported module: http://localhost/assets/Editor-abc.js', '编辑器加载失败，请重新加载或返回工程列表。'],
  ['Loading chunk 42 failed.', '编辑器加载失败，请重新加载或返回工程列表。'],
  ['Install rhythm-lite and music-semantics-lite before music analysis', '请重试'],
  ['Music analysis timed out after 600000 ms', '请重试'],
  ['Decoded media contains no audio samples', '请重试'],
  ['Web Audio decoding is unavailable in this browser', '请重试'],
  ['MediaPipe selfie segmenter is unavailable', '请重试'],
  ['could not read image (HTTP 404)', '请重试'],
  ['cannot convert this video (no usable tracks)', '请重试'],
  ['background removal supports video and image media, not audio', '请重试'],
  ['preview proxy request failed (502)', '请重试'],
  ['preview media failed to play', '请重试'],
  ['some unknown tracking failure', '运动跟踪失败，请重试。'],
  ['some unknown readiness failure', '时间线准备失败，请重试。'],
];
for (const [raw, generic] of samples) {
  const shown = displaySurfaceError(raw, tAr, generic);
  assert.ok(ARABIC.test(shown), `not Arabic for: ${raw} -> ${shown}`);
  assert.ok(!CJK.test(shown), `CJK left for: ${raw} -> ${shown}`);
  const shownEn = displaySurfaceError(raw, tEn, generic);
  assert.ok(!CJK.test(shownEn), `EN CJK left for: ${raw} -> ${shownEn}`);
}

// Warnings (no generic key): known shapes translate, free detail verbatim.
assert.ok(ARABIC.test(displaySurfaceError('clip.mp4: in-point is past the end of the file', tAr)));
assert.ok(ARABIC.test(displaySurfaceError('clip.mp4: runs 1.25 s past the end of the file; cut at its end', tAr)));
assert.ok(ARABIC.test(displaySurfaceError('audio not found locally: /media/uploads/a.mp3', tAr)));
assert.ok(ARABIC.test(displaySurfaceError('import-srt: invalid draft name', tAr)));
assert.equal(displaySurfaceError('some capcut-cli detail', tAr), 'some capcut-cli detail');

// Unknown collapses to generic in ar/en, verbatim in zh; Arabic passes.
assert.equal(displaySurfaceError('totally unknown failure', tAr, '评论保存失败'), AR['评论保存失败']);
assert.equal(displaySurfaceError('totally unknown failure', tEn, '评论保存失败'), EN['评论保存失败']);
assert.equal(displaySurfaceError('totally unknown failure', tZh, '评论保存失败'), 'totally unknown failure');
assert.equal(displaySurfaceError('فشل جاهز', tAr, '评论保存失败'), 'فشل جاهز');

// Wiring: every display point still routes through the mapper.
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const wired: Array<[string, number]> = [
  ['src/captions/CaptionsPanel.tsx', 1],
  ['src/captions/CaptionTrackLane.tsx', 1],
  ['src/scene-detection/SceneDetectionDialog.tsx', 4],
  ['src/review/ReviewCommentsButton.tsx', 2],
  ['src/export/ExportDialogTabs.tsx', 3],
  ['src/app/EditorGuards.tsx', 1],
  ['src/audio/intelligence/MusicAnalysisBadge.tsx', 1],
  ['src/captions/CaptionStyleMenu.tsx', 3],
  ['src/components/settings/DesignStyleTransferButtons.tsx', 2],
  ['src/editor/TimelineReadinessGate.tsx', 1],
  ['src/script-to-video/ScriptToVideoStatus.tsx', 1],
  ['src/tracking/MotionTrackingDialog.tsx', 1],
  ['src/background-removal/BackgroundRemovalStatus.tsx', 1],
  ['src/components/GenerationActivity.tsx', 1],
  ['src/transcript/useTranscript.ts', 2],
  ['src/media/MediaPoolCard.tsx', 1],
  ['src/export/ExportDialogParts.tsx', 1],
  ['src/components/chat/ChatComposerOverlays.tsx', 1],
];
// Template compile overlays localize the label via t() and keep raw detail.
for (const file of ['src/editor/TimelineGraphicLayers.tsx', 'src/editor/TimelineReadinessGate.tsx']) {
  const source = readFileSync(join(root, file), 'utf8');
  assert.ok(source.includes("t('模板编译错误')"), `${file} lost compile-label localization`);
}
for (const [file, min] of wired) {
  const source = readFileSync(join(root, file), 'utf8');
  const count = source.split('displaySurfaceError(').length - 1;
  assert.ok(count >= min, `${file} lost displaySurfaceError wiring (${count} < ${min})`);
}

console.log(`surfaceError.verify: ${SURFACE_ERROR_KEYS.length} keys, ${samples.length} samples OK`);
