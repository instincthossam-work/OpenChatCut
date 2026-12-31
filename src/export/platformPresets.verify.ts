import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_VIDEO_BITRATE_MBPS, MIN_VIDEO_BITRATE_MBPS } from './bitrate';
import { EXPORT_FPS_OPTIONS, EXPORT_RESOLUTIONS } from './mediaSettings';
import {
  PLATFORM_PRESETS,
  applyPlatformPreset,
  assessPlatformPreset,
  platformPresetById,
} from './platformPresets';

// Catalog integrity: unique ids, sane delivery sizes, knobs the export
// pipeline actually accepts (fps/resolution options, bitrate clamp range).
assert.equal(new Set(PLATFORM_PRESETS.map((preset) => preset.id)).size, PLATFORM_PRESETS.length,
  'platform preset ids are unique');
for (const preset of PLATFORM_PRESETS) {
  assert.ok(preset.width > 0 && preset.height > 0 && preset.width % 2 === 0 && preset.height % 2 === 0,
    `${preset.id} target size is even and positive`);
  assert.ok((EXPORT_FPS_OPTIONS as readonly number[]).includes(preset.fps),
    `${preset.id} fps is an export option`);
  assert.ok(preset.resolution in EXPORT_RESOLUTIONS, `${preset.id} resolution is an export option`);
  assert.ok(preset.bitrateMbps >= MIN_VIDEO_BITRATE_MBPS && preset.bitrateMbps <= MAX_VIDEO_BITRATE_MBPS,
    `${preset.id} bitrate is inside the export clamp`);
  assert.ok(preset.safeArea.bottom > 0 && preset.safeArea.bottom < 0.5
    && preset.safeArea.right >= 0 && preset.safeArea.right < 0.5,
  `${preset.id} safe-area insets are fractions of the frame`);
  // The resolution knob scales the shorter canvas side, so it must land on
  // the preset's shorter side for a matching canvas.
  assert.equal(EXPORT_RESOLUTIONS[preset.resolution], Math.min(preset.width, preset.height),
    `${preset.id} resolution lands on its target size`);
}

const shorts = platformPresetById('youtube-shorts')!;
assert.deepEqual([shorts.width, shorts.height, shorts.ratio], [1080, 1920, '9:16']);
assert.equal(platformPresetById('custom'), null, 'custom is not a preset');
assert.equal(platformPresetById('nope'), null, 'unknown id resolves to null');

// One click applies the full settings patch.
assert.deepEqual(applyPlatformPreset(shorts), {
  codec: 'h264', resolution: '1080p', fps: 30, bitrateMode: 'custom', customBitrateMbps: 16,
});

// Matching canvas, in-range duration: no advisories.
assert.deepEqual(assessPlatformPreset(shorts, { width: 1080, height: 1920, durationSeconds: 45 }), []);

// Negative: a 16:9 canvas must be flagged, never silently "converted".
const mismatch = assessPlatformPreset(shorts, { width: 1920, height: 1080, durationSeconds: 45 });
assert.deepEqual(mismatch.map((issue) => issue.code), ['aspect_mismatch']);
assert.equal(mismatch[0]!.params.ratio, '9:16');
assert.equal(mismatch[0]!.params.canvas, '1920×1080');

// Negative: over the recommended short-form ceiling.
assert.deepEqual(
  assessPlatformPreset(shorts, { width: 1080, height: 1920, durationSeconds: 240 })
    .map((issue) => issue.code),
  ['duration_over_recommended'],
);

// Matching ratio but a small canvas: upscale advisory, no aspect error.
assert.deepEqual(
  assessPlatformPreset(shorts, { width: 540, height: 960, durationSeconds: 30 })
    .map((issue) => issue.code),
  ['canvas_below_target'],
);

// 4:5 feed and 16:9 YouTube presets match their own canvases only.
const feed = platformPresetById('facebook-feed')!;
assert.deepEqual(assessPlatformPreset(feed, { width: 1080, height: 1350, durationSeconds: 900 }), []);
assert.deepEqual(
  assessPlatformPreset(feed, { width: 1080, height: 1920 }).map((issue) => issue.code),
  ['aspect_mismatch'],
);
const youtube = platformPresetById('youtube')!;
assert.deepEqual(assessPlatformPreset(youtube, { width: 1920, height: 1080, durationSeconds: 3600 }), []);

// WhatsApp Status: the seventh preset, exact delivery specs pinned —
// 1080×1920 9:16, lean 8 Mbps (WhatsApp recompresses), 60s advisory
// ceiling, reply-bar-only safe area (bottom 12%, right 4%).
assert.equal(PLATFORM_PRESETS.length, 15, 'fifteen platform presets');
const whatsapp = platformPresetById('whatsapp-status')!;
assert.deepEqual(
  [whatsapp.label, whatsapp.width, whatsapp.height, whatsapp.ratio,
    whatsapp.resolution, whatsapp.fps, whatsapp.bitrateMbps,
    whatsapp.maxDurationSeconds, whatsapp.safeArea],
  ['WhatsApp Status', 1080, 1920, '9:16', '1080p', 30, 8, 60,
    { bottom: 0.12, right: 0.04 }],
);
assert.deepEqual(applyPlatformPreset(whatsapp), {
  codec: 'h264', resolution: '1080p', fps: 30, bitrateMode: 'custom', customBitrateMbps: 8,
});
// Exactly 60s on a matching canvas passes; 61s is advisory-only.
assert.deepEqual(
  assessPlatformPreset(whatsapp, { width: 1080, height: 1920, durationSeconds: 60 }), [],
  'WhatsApp Status at exactly 60s passes',
);
const whatsappLong = assessPlatformPreset(
  whatsapp, { width: 1080, height: 1920, durationSeconds: 61 },
);
assert.deepEqual(whatsappLong.map((issue) => issue.code), ['duration_over_recommended']);
assert.deepEqual(whatsappLong[0]!.params, { duration: 61, max: 60 });
assert.deepEqual(
  assessPlatformPreset(whatsapp, { width: 1920, height: 1080, durationSeconds: 30 })
    .map((issue) => issue.code),
  ['aspect_mismatch'],
  'WhatsApp Status flags a 16:9 canvas',
);

// LinkedIn: the eighth preset, exact delivery specs pinned —
// 1080×1920 9:16, 12 Mbps, 600s advisory (Page cap; member posts
// allow 900s), bottom author/caption overlay 16%, light right
// action column 6%.
const linkedin = platformPresetById('linkedin')!;
assert.deepEqual(
  [linkedin.label, linkedin.width, linkedin.height, linkedin.ratio,
    linkedin.resolution, linkedin.fps, linkedin.bitrateMbps,
    linkedin.maxDurationSeconds, linkedin.safeArea],
  ['LinkedIn', 1080, 1920, '9:16', '1080p', 30, 12, 600,
    { bottom: 0.16, right: 0.06 }],
);
assert.deepEqual(applyPlatformPreset(linkedin), {
  codec: 'h264', resolution: '1080p', fps: 30, bitrateMode: 'custom', customBitrateMbps: 12,
});
// Exactly 600s on a matching canvas passes; 601s is advisory-only.
assert.deepEqual(
  assessPlatformPreset(linkedin, { width: 1080, height: 1920, durationSeconds: 600 }), [],
  'LinkedIn at exactly 600s passes',
);
const linkedinLong = assessPlatformPreset(
  linkedin, { width: 1080, height: 1920, durationSeconds: 601 },
);
assert.deepEqual(linkedinLong.map((issue) => issue.code), ['duration_over_recommended']);
assert.deepEqual(linkedinLong[0]!.params, { duration: 601, max: 600 });
assert.deepEqual(
  assessPlatformPreset(linkedin, { width: 1920, height: 1080, durationSeconds: 30 })
    .map((issue) => issue.code),
  ['aspect_mismatch'],
  'LinkedIn flags a 16:9 canvas',
);

// Snapchat Spotlight: the ninth preset, exact delivery specs pinned —
// 1080×1920 9:16, lean 8 Mbps (Snap recompresses), 300s advisory
// (5-minute upload ceiling; the old 60s cap is gone), bottom
// profile/description overlay 18%, right action rail 12%.
const snapchat = platformPresetById('snapchat-spotlight')!;
assert.deepEqual(
  [snapchat.label, snapchat.width, snapchat.height, snapchat.ratio,
    snapchat.resolution, snapchat.fps, snapchat.bitrateMbps,
    snapchat.maxDurationSeconds, snapchat.safeArea],
  ['Snapchat Spotlight', 1080, 1920, '9:16', '1080p', 30, 8, 300,
    { bottom: 0.18, right: 0.12 }],
);
assert.deepEqual(applyPlatformPreset(snapchat), {
  codec: 'h264', resolution: '1080p', fps: 30, bitrateMode: 'custom', customBitrateMbps: 8,
});
// Exactly 300s on a matching canvas passes; 301s is advisory-only.
assert.deepEqual(
  assessPlatformPreset(snapchat, { width: 1080, height: 1920, durationSeconds: 300 }), [],
  'Snapchat Spotlight at exactly 300s passes',
);
const snapchatLong = assessPlatformPreset(
  snapchat, { width: 1080, height: 1920, durationSeconds: 301 },
);
assert.deepEqual(snapchatLong.map((issue) => issue.code), ['duration_over_recommended']);
assert.deepEqual(snapchatLong[0]!.params, { duration: 301, max: 300 });
assert.deepEqual(
  assessPlatformPreset(snapchat, { width: 1920, height: 1080, durationSeconds: 30 })
    .map((issue) => issue.code),
  ['aspect_mismatch'],
  'Snapchat Spotlight flags a 16:9 canvas',
);

// X (Twitter): the tenth preset, exact delivery specs pinned —
// 1080×1920 9:16, lean 10 Mbps (X recompresses), 140s advisory
// (free-account ceiling; Premium allows far longer), bottom
// handle/post-text/action-row overlay 22%, right action rail 14%.
const xVideo = platformPresetById('x-video')!;
assert.deepEqual(
  [xVideo.label, xVideo.width, xVideo.height, xVideo.ratio,
    xVideo.resolution, xVideo.fps, xVideo.bitrateMbps,
    xVideo.maxDurationSeconds, xVideo.safeArea],
  ['X (Twitter)', 1080, 1920, '9:16', '1080p', 30, 10, 140,
    { bottom: 0.22, right: 0.14 }],
);
assert.deepEqual(applyPlatformPreset(xVideo), {
  codec: 'h264', resolution: '1080p', fps: 30, bitrateMode: 'custom', customBitrateMbps: 10,
});
// Exactly 140s on a matching canvas passes; 141s is advisory-only.
assert.deepEqual(
  assessPlatformPreset(xVideo, { width: 1080, height: 1920, durationSeconds: 140 }), [],
  'X (Twitter) at exactly 140s passes',
);
const xVideoLong = assessPlatformPreset(
  xVideo, { width: 1080, height: 1920, durationSeconds: 141 },
);
assert.deepEqual(xVideoLong.map((issue) => issue.code), ['duration_over_recommended']);
assert.deepEqual(xVideoLong[0]!.params, { duration: 141, max: 140 });
assert.deepEqual(
  assessPlatformPreset(xVideo, { width: 1920, height: 1080, durationSeconds: 30 })
    .map((issue) => issue.code),
  ['aspect_mismatch'],
  'X (Twitter) flags a 16:9 canvas',
);

// Threads: the eleventh preset, exact delivery specs pinned —
// 1080×1920 9:16, lean 10 Mbps (Threads re-encodes), 300s advisory
// (5-minute hard cap / 1 GB), bottom caption + like/comment/reshare
// row 16%, right action buttons 6% (feed surface, like LinkedIn).
const threads = platformPresetById('threads')!;
assert.deepEqual(
  [threads.label, threads.width, threads.height, threads.ratio,
    threads.resolution, threads.fps, threads.bitrateMbps,
    threads.maxDurationSeconds, threads.safeArea],
  ['Threads', 1080, 1920, '9:16', '1080p', 30, 10, 300,
    { bottom: 0.16, right: 0.06 }],
);
assert.deepEqual(applyPlatformPreset(threads), {
  codec: 'h264', resolution: '1080p', fps: 30, bitrateMode: 'custom', customBitrateMbps: 10,
});
// Exactly 300s on a matching canvas passes; 301s is advisory-only.
assert.deepEqual(
  assessPlatformPreset(threads, { width: 1080, height: 1920, durationSeconds: 300 }), [],
  'Threads at exactly 300s passes',
);
const threadsLong = assessPlatformPreset(
  threads, { width: 1080, height: 1920, durationSeconds: 301 },
);
assert.deepEqual(threadsLong.map((issue) => issue.code), ['duration_over_recommended']);
assert.deepEqual(threadsLong[0]!.params, { duration: 301, max: 300 });
assert.deepEqual(
  assessPlatformPreset(threads, { width: 1920, height: 1080, durationSeconds: 30 })
    .map((issue) => issue.code),
  ['aspect_mismatch'],
  'Threads flags a 16:9 canvas',
);

// Kwai: the twelfth preset, exact delivery specs pinned —
// 1080×1920 9:16, lean 10 Mbps (Kwai recompresses), 300s advisory
// (documented in-app recording cap; no upload ceiling published),
// bottom caption overlay 20%, right action rail 14% (like TikTok).
const kwai = platformPresetById('kwai')!;
assert.deepEqual(
  [kwai.label, kwai.width, kwai.height, kwai.ratio,
    kwai.resolution, kwai.fps, kwai.bitrateMbps,
    kwai.maxDurationSeconds, kwai.safeArea],
  ['Kwai', 1080, 1920, '9:16', '1080p', 30, 10, 300,
    { bottom: 0.2, right: 0.14 }],
);
assert.deepEqual(applyPlatformPreset(kwai), {
  codec: 'h264', resolution: '1080p', fps: 30, bitrateMode: 'custom', customBitrateMbps: 10,
});
// Exactly 300s on a matching canvas passes; 301s is advisory-only.
assert.deepEqual(
  assessPlatformPreset(kwai, { width: 1080, height: 1920, durationSeconds: 300 }), [],
  'Kwai at exactly 300s passes',
);
const kwaiLong = assessPlatformPreset(
  kwai, { width: 1080, height: 1920, durationSeconds: 301 },
);
assert.deepEqual(kwaiLong.map((issue) => issue.code), ['duration_over_recommended']);
assert.deepEqual(kwaiLong[0]!.params, { duration: 301, max: 300 });
assert.deepEqual(
  assessPlatformPreset(kwai, { width: 1920, height: 1080, durationSeconds: 30 })
    .map((issue) => issue.code),
  ['aspect_mismatch'],
  'Kwai flags a 16:9 canvas',
);

// Pinterest: the thirteenth preset, exact delivery specs pinned —
// 1080×1920 9:16 (Pinterest's full-bleed recommendation), lean
// 10 Mbps (no published bitrate; Pinterest recompresses), 300s
// (Pinterest's stated 5-minute organic video Pin maximum), and
// Pinterest's published safe zone rounded: bottom 790/1920 ≈ 41%,
// right 195/1080 ≈ 18%.
const pinterest = platformPresetById('pinterest')!;
assert.deepEqual(
  [pinterest.label, pinterest.width, pinterest.height, pinterest.ratio,
    pinterest.resolution, pinterest.fps, pinterest.bitrateMbps,
    pinterest.maxDurationSeconds, pinterest.safeArea],
  ['Pinterest', 1080, 1920, '9:16', '1080p', 30, 10, 300,
    { bottom: 0.41, right: 0.18 }],
);
assert.deepEqual(applyPlatformPreset(pinterest), {
  codec: 'h264', resolution: '1080p', fps: 30, bitrateMode: 'custom', customBitrateMbps: 10,
});
// Exactly 300s on a matching canvas passes; 301s is advisory-only.
assert.deepEqual(
  assessPlatformPreset(pinterest, { width: 1080, height: 1920, durationSeconds: 300 }), [],
  'Pinterest at exactly 300s passes',
);
const pinterestLong = assessPlatformPreset(
  pinterest, { width: 1080, height: 1920, durationSeconds: 301 },
);
assert.deepEqual(pinterestLong.map((issue) => issue.code), ['duration_over_recommended']);
assert.deepEqual(pinterestLong[0]!.params, { duration: 301, max: 300 });
assert.deepEqual(
  assessPlatformPreset(pinterest, { width: 1920, height: 1080, durationSeconds: 30 })
    .map((issue) => issue.code),
  ['aspect_mismatch'],
  'Pinterest flags a 16:9 canvas',
);

// Telegram: the fourteenth preset, exact delivery specs pinned —
// 1080×1920 9:16, 12 Mbps (no forced recompression like the swipe
// feeds; 2 GB free / 4 GB Premium file cap per the Telegram FAQ),
// maxDurationSeconds null (Telegram caps file size only, no video
// duration limit — first vertical preset without a duration
// advisory), and minimal safe area (caption sits below the media,
// no immersive overlay rail): bottom 8%, right 4%.
const telegram = platformPresetById('telegram')!;
assert.deepEqual(
  [telegram.label, telegram.width, telegram.height, telegram.ratio,
    telegram.resolution, telegram.fps, telegram.bitrateMbps,
    telegram.maxDurationSeconds, telegram.safeArea],
  ['Telegram', 1080, 1920, '9:16', '1080p', 30, 12, null,
    { bottom: 0.08, right: 0.04 }],
);
assert.deepEqual(applyPlatformPreset(telegram), {
  codec: 'h264', resolution: '1080p', fps: 30, bitrateMode: 'custom', customBitrateMbps: 12,
});
// No duration ceiling: even an hour-long video gets no duration
// advisory on a matching canvas.
assert.deepEqual(
  assessPlatformPreset(telegram, { width: 1080, height: 1920, durationSeconds: 3600 }), [],
  'Telegram at 3600s produces no duration advisory (null ceiling)',
);
assert.deepEqual(
  assessPlatformPreset(telegram, { width: 1920, height: 1080, durationSeconds: 30 })
    .map((issue) => issue.code),
  ['aspect_mismatch'],
  'Telegram flags a 16:9 canvas',
);

const likee = platformPresetById('likee')!;
assert.deepEqual(
  [likee.label, likee.width, likee.height, likee.ratio,
    likee.resolution, likee.fps, likee.bitrateMbps,
    likee.maxDurationSeconds, likee.safeArea],
  ['Likee', 1080, 1920, '9:16', '1080p', 30, 10, 60,
    { bottom: 0.2, right: 0.14 }],
);
assert.deepEqual(applyPlatformPreset(likee), {
  codec: 'h264', resolution: '1080p', fps: 30, bitrateMode: 'custom', customBitrateMbps: 10,
});
assert.deepEqual(
  assessPlatformPreset(likee, { width: 1080, height: 1920, durationSeconds: 60 }), [],
  'Likee at exactly 60s is ok',
);
assert.deepEqual(
  assessPlatformPreset(likee, { width: 1080, height: 1920, durationSeconds: 61 })
    .map((issue) => [issue.code, issue.params]),
  [['duration_over_recommended', { duration: 61, max: 60 }]],
  'Likee at 61s flags the advisory ceiling',
);
assert.deepEqual(
  assessPlatformPreset(likee, { width: 1920, height: 1080, durationSeconds: 30 })
    .map((issue) => issue.code),
  ['aspect_mismatch'],
  'Likee flags a 16:9 canvas',
);

// Degenerate canvas input never throws and never invents issues.
assert.deepEqual(assessPlatformPreset(shorts, { width: 0, height: 0 }), []);
assert.deepEqual(assessPlatformPreset(shorts, { width: Number.NaN, height: 1920 }), []);

// Wiring guard: the export dialog must actually offer and apply the presets,
// and every user-facing key must exist in both EN and AR dictionaries.
const dialog = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
for (const token of ['PLATFORM_PRESETS', 'applyPlatformPreset', 'assessPlatformPreset', "t('发布平台预设')"]) {
  assert.ok(dialog.includes(token), `ExportDialogTabs wires ${token}`);
}
const enDict = readFileSync(new URL('../i18n/dict/en/exportPanel.ts', import.meta.url), 'utf8');
const arDict = readFileSync(new URL('../i18n/dict/ar/exportPanel.ts', import.meta.url), 'utf8');
const keys = [
  '发布平台预设', '自定义（手动）',
  ...PLATFORM_PRESETS.map((preset) => preset.label),
  ...assessPlatformPreset(shorts, { width: 1920, height: 1080, durationSeconds: 999 })
    .map((issue) => issue.messageKey),
  assessPlatformPreset(shorts, { width: 540, height: 960 })[0]!.messageKey,
  '目标 {width}×{height}（{ratio}）· {fps} fps · {mbps} Mbps',
  '字幕安全区：避开底部 {bottom}% 与右侧 {right}% 的平台按钮区。',
];
for (const key of keys) {
  assert.ok(enDict.includes(`'${key}'`), `EN dict has platform preset key: ${key}`);
  assert.ok(arDict.includes(`'${key}'`), `AR dict has platform preset key: ${key}`);
}

console.log(`platformPresets.verify OK (${PLATFORM_PRESETS.length} presets)`);
