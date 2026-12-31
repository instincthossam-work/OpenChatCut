import type { VideoBitrateMode } from './bitrate';
import type { ExportResolution } from './mediaSettings';

/**
 * One-click publishing presets for the export dialog.
 *
 * A preset only drives the existing export knobs (codec / resolution / fps /
 * bitrate). It deliberately does NOT resize or re-ratio the canvas: the export
 * pipeline scales the timeline canvas preserving its aspect, so pretending a
 * 16:9 timeline becomes a 9:16 Short would silently ship the wrong shape.
 * Instead `assessPlatformPreset` surfaces the mismatch (and duration /
 * upscale advisories) so the user fixes the timeline ratio first.
 *
 * Bitrates and safe-area insets are delivery recommendations, not platform
 * guarantees; `maxDurationSeconds` is the recommended ceiling for the
 * short-form surface, reported as an advisory only.
 */
export type PlatformPresetId =
  | 'youtube-shorts'
  | 'instagram-reels'
  | 'tiktok'
  | 'facebook-reels'
  | 'whatsapp-status'
  | 'linkedin'
  | 'snapchat-spotlight'
  | 'x-video'
  | 'threads'
  | 'kwai'
  | 'pinterest'
  | 'telegram'
  | 'likee'
  | 'facebook-feed'
  | 'youtube';

export interface PlatformPreset {
  id: PlatformPresetId;
  /** i18n key (Chinese original / brand name); rendered through t(). */
  label: string;
  /** Target delivery size in pixels. */
  width: number;
  height: number;
  /** Short ratio badge, e.g. "9:16". */
  ratio: string;
  resolution: ExportResolution;
  fps: number;
  bitrateMbps: number;
  /** Recommended duration ceiling for the surface; null = no advisory. */
  maxDurationSeconds: number | null;
  /** Fraction of the frame covered by platform UI (buttons, caption text). */
  safeArea: { bottom: number; right: number };
}

export const PLATFORM_PRESETS: readonly PlatformPreset[] = [
  {
    id: 'youtube-shorts', label: 'YouTube Shorts', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 16, maxDurationSeconds: 180,
    safeArea: { bottom: 0.18, right: 0.12 },
  },
  {
    id: 'instagram-reels', label: 'Instagram Reels', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 12, maxDurationSeconds: 180,
    safeArea: { bottom: 0.22, right: 0.14 },
  },
  {
    id: 'tiktok', label: 'TikTok', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 10, maxDurationSeconds: 600,
    safeArea: { bottom: 0.2, right: 0.14 },
  },
  {
    id: 'facebook-reels', label: 'Facebook Reels', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 12, maxDurationSeconds: 180,
    safeArea: { bottom: 0.2, right: 0.12 },
  },
  {
    // WhatsApp recompresses Status uploads hard, so a leaner 8 Mbps keeps
    // the file small without feeding the recompression more than it keeps;
    // the safe area is just the reply bar at the bottom (no right button
    // rail). Both are recommendations, like every preset here.
    id: 'whatsapp-status', label: 'WhatsApp Status', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 8, maxDurationSeconds: 60,
    safeArea: { bottom: 0.12, right: 0.04 },
  },
  {
    // LinkedIn accepts vertical 9:16 up to 1080×1920 (organic range
    // 1:2.4–2.4:1, bitrate up to 30 Mbps). Duration: member posts allow
    // 15 min but Company/Career Pages cap at 10 min, so 600s is the
    // conservative advisory that is safe on both — not a short-form
    // ceiling. Safe area: author/caption overlay at the bottom, only a
    // light right-side action column (no heavy rail like TikTok/Reels).
    id: 'linkedin', label: 'LinkedIn', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 12, maxDurationSeconds: 600,
    safeArea: { bottom: 0.16, right: 0.06 },
  },
  {
    // Snapchat Spotlight is full-screen vertical 9:16 (web uploads are
    // auto-cropped to it; 540×960 is the documented floor). Duration:
    // the old 60s cap is gone — Snap's newsroom (Mar 2024) allows
    // uploads up to 5 minutes to Spotlight and the Public Profile API
    // documents 5–300s, so 300s is the advisory ceiling (the web
    // uploader route is stricter at 60s). Snap recompresses hard, so a
    // leaner 8 Mbps like WhatsApp Status. Safe area: profile +
    // description overlay at the bottom and the right action rail
    // (like/favorite/share), in line with Shorts.
    id: 'snapchat-spotlight', label: 'Snapchat Spotlight', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 8, maxDurationSeconds: 300,
    safeArea: { bottom: 0.18, right: 0.12 },
  },
  {
    // X vertical video is full-screen 9:16 in the immersive player
    // (1080×1920 in X's ad specs; the web help page caps upright
    // uploads at 1200×1900 as written, but 9:16 is inside its
    // 1:2.39–2.39:1 ratio range). Duration: 140s (2:20) is the
    // free-account ceiling (512 MB file cap); Premium allows just
    // under 4 hours / 16 GB, so 140s is the safe advisory that never
    // over-promises a free account. X recompresses, so a lean
    // 10 Mbps (top of X's 6–10 Mbps ad guidance; a full 140s file
    // stays ~175 MB, well under 512 MB). Safe area: handle + post
    // text + action row at the bottom and the right action rail
    // (like/reply/repost/bookmark/share) in the immersive player —
    // X publishes no safe zone, so this mirrors Instagram Reels.
    id: 'x-video', label: 'X (Twitter)', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 10, maxDurationSeconds: 140,
    safeArea: { bottom: 0.22, right: 0.14 },
  },
  {
    // Threads vertical video is 9:16 1080×1920 (Meta's Threads API
    // accepts VBR up to 100 Mbps; delivery guides recommend
    // 8–10 Mbps at 1080p). Duration: 300s (5 minutes) is the hard
    // cap, with a 1 GB file ceiling. Threads re-encodes, so a lean
    // 10 Mbps gives the re-encode a clean source while a full 300s
    // file stays ~375 MB, well under 1 GB. Safe area: Meta
    // publishes no safe zone, so this is a third-party estimate for
    // the feed surface (not an immersive rail) — caption plus
    // like/comment/reshare row at the bottom (~290px of 1920),
    // action buttons on the right (~60px of 1080), like LinkedIn.
    id: 'threads', label: 'Threads', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 10, maxDurationSeconds: 300,
    safeArea: { bottom: 0.16, right: 0.06 },
  },
  {
    // Kwai (Kuaishou's international short-video app) is a full-screen
    // vertical swipe feed, so 9:16 1080×1920 like TikTok. Kwai
    // publishes no upload specs: its creator page only documents
    // in-app recording up to 5 minutes, with no stated album-upload
    // ceiling, resolution, or file size — so 300s is a conservative
    // advisory mirroring the documented recording cap, not a hard
    // upload limit. Kwai recompresses, so a lean 10 Mbps like TikTok.
    // Safe area: Kwai publishes no safe zone, so this mirrors
    // TikTok's immersive surface — caption/author overlay at the
    // bottom, right action rail (like/comment/share).
    id: 'kwai', label: 'Kwai', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 10, maxDurationSeconds: 300,
    safeArea: { bottom: 0.2, right: 0.14 },
  },
  {
    // Pinterest video Pins: Pinterest's own Pin specs recommend
    // 9:16 / 1080×1920 for full-bleed video (1:2, 2:3, 3:4, 4:5,
    // 1:1 also accepted) and cap organic video Pins at 4s–5 minutes,
    // so 300s here is Pinterest's stated maximum, surfaced as an
    // advisory like every preset. Pinterest publishes no bitrate or
    // video file-size ceiling; it recompresses, so a lean 10 Mbps
    // like TikTok/Kwai. Safe area is Pinterest's published text safe
    // zone for 1080×1920, rounded: bottom 790px of 1920 ≈ 41%,
    // right 195px of 1080 ≈ 18% — far deeper at the bottom than the
    // swipe-feed surfaces, so captions lift higher here on purpose.
    id: 'pinterest', label: 'Pinterest', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 10, maxDurationSeconds: 300,
    safeArea: { bottom: 0.41, right: 0.18 },
  },
  {
    // Telegram channels/chats: video is sent as media with a file-size
    // cap only (2 GB free / 4 GB Premium, per the Telegram FAQ) and NO
    // video duration limit, so maxDurationSeconds is null — the first
    // vertical preset without a duration advisory. Vertical 9:16
    // 1080×1920 matches how channel/chat media is watched on phones.
    // Telegram does not force recompression like the swipe feeds and
    // allows 2 GB files, so a slightly richer 12 Mbps than TikTok's
    // 10, still lean. Safe area: there is no immersive overlay rail —
    // the caption sits below the media in channel/chat view — so
    // minimal insets like facebook-feed/youtube (bottom 8%, right 4%).
    // (Limits researched 2026-12-31: dmcrew.io/blog/telegram-file-size-limit,
    // adminhub.tools/blog/telegram-limits/, teleboost.app/tools/telegram-limits,
    // all citing the Telegram FAQ / client configuration.)
    id: 'telegram', label: 'Telegram', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 12, maxDurationSeconds: null,
    safeArea: { bottom: 0.08, right: 0.04 },
  },
  {
    // Likee (BIGO's short-video app, active in Egypt/MENA) is a
    // full-screen vertical swipe feed, so 9:16 1080×1920 like
    // TikTok/Kwai. Likee publishes no official upload specs (no
    // help-centre duration/resolution/caption limits found,
    // researched 2026-12-31): third-party spec summaries report a
    // 60s typical maximum (older guides say 40s in-app clips), so
    // 60s is a conservative advisory, not a claimed hard upload
    // limit. Likee recompresses, so a lean 10 Mbps like TikTok.
    // Safe area: Likee publishes no safe zone, so this mirrors
    // TikTok's immersive surface — caption/author overlay at the
    // bottom, right action rail (like/comment/share/gifts).
    id: 'likee', label: 'Likee', width: 1080, height: 1920, ratio: '9:16',
    resolution: '1080p', fps: 30, bitrateMbps: 10, maxDurationSeconds: 60,
    safeArea: { bottom: 0.2, right: 0.14 },
  },
  {
    id: 'facebook-feed', label: 'Facebook 信息流', width: 1080, height: 1350, ratio: '4:5',
    resolution: '1080p', fps: 30, bitrateMbps: 12, maxDurationSeconds: null,
    safeArea: { bottom: 0.08, right: 0.04 },
  },
  {
    id: 'youtube', label: 'YouTube 横屏', width: 1920, height: 1080, ratio: '16:9',
    resolution: '1080p', fps: 30, bitrateMbps: 16, maxDurationSeconds: null,
    safeArea: { bottom: 0.08, right: 0.04 },
  },
];

export function platformPresetById(id: string): PlatformPreset | null {
  return PLATFORM_PRESETS.find((preset) => preset.id === id) ?? null;
}

export interface PlatformPresetSettings {
  codec: 'h264';
  resolution: ExportResolution;
  fps: number;
  bitrateMode: VideoBitrateMode;
  customBitrateMbps: number;
}

/** The export-dialog settings a preset applies, in one click. */
export function applyPlatformPreset(preset: PlatformPreset): PlatformPresetSettings {
  return {
    codec: 'h264',
    resolution: preset.resolution,
    fps: preset.fps,
    bitrateMode: 'custom',
    customBitrateMbps: preset.bitrateMbps,
  };
}

export type PlatformPresetIssueCode =
  | 'aspect_mismatch'
  | 'canvas_below_target'
  | 'duration_over_recommended';

export interface PlatformPresetIssue {
  code: PlatformPresetIssueCode;
  /** i18n key for the user-facing message; params fill its placeholders. */
  messageKey: string;
  params: Record<string, string | number>;
}

export interface PlatformPresetCanvas {
  width: number;
  height: number;
  durationSeconds?: number;
}

const ASPECT_TOLERANCE = 0.01;

/**
 * Preflight a canvas against a preset. Aspect mismatch is the important one:
 * export preserves canvas aspect, so a mismatched timeline will not become
 * the platform shape no matter which preset is picked.
 */
export function assessPlatformPreset(
  preset: PlatformPreset,
  canvas: PlatformPresetCanvas,
): PlatformPresetIssue[] {
  const issues: PlatformPresetIssue[] = [];
  const width = Number(canvas.width);
  const height = Number(canvas.height);
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return issues;
  }
  const targetRatio = preset.width / preset.height;
  const canvasRatio = width / height;
  const aspectMatches = Math.abs(canvasRatio - targetRatio) / targetRatio <= ASPECT_TOLERANCE;
  if (!aspectMatches) {
    issues.push({
      code: 'aspect_mismatch',
      messageKey: '当前画布为 {canvas}，与该平台的 {ratio} 不一致；导出会保持画布比例，请先把时间线比例改成 {ratio}。',
      params: { canvas: `${Math.round(width)}×${Math.round(height)}`, ratio: preset.ratio },
    });
  } else if (Math.min(width, height) < Math.min(preset.width, preset.height) * 0.99) {
    issues.push({
      code: 'canvas_below_target',
      messageKey: '画布小于 {width}×{height}，导出会放大到该尺寸，清晰度不会因此提升。',
      params: { width: preset.width, height: preset.height },
    });
  }
  const duration = Number(canvas.durationSeconds);
  if (
    preset.maxDurationSeconds !== null
    && Number.isFinite(duration)
    && duration > preset.maxDurationSeconds
  ) {
    issues.push({
      code: 'duration_over_recommended',
      messageKey: '时长 {duration} 秒，超过该平台短视频的推荐上限 {max} 秒。',
      params: { duration: Math.round(duration), max: preset.maxDurationSeconds },
    });
  }
  return issues;
}
