import {
  assessPlatformPreset,
  platformPresetById,
  type PlatformPresetCanvas,
} from './platformPresets';
import {
  GENERIC_PLATFORM_SELECTION,
  normalizePlatformSelection,
} from './platformSelection';
import {
  normalizePlatformPublishMeta,
  type PlatformPublishMeta,
} from './platformPublishMeta';
import { assessPlatformPublishLimits } from './platformPublishLimits';

/**
 * One glanceable publish-readiness checklist for the export dialog,
 * combining the checks that already exist elsewhere in it: timeline
 * contents, canvas shape / duration against the selected platform
 * preset (assessPlatformPreset), publish-text presence and limits
 * (assessPlatformPublishLimits), cover availability, and subtitles
 * (an SRT to upload next to the video).
 *
 * Advisory only, like the modules it reuses: nothing here blocks
 * export, copy, or downloads, and no logic is duplicated — shape,
 * duration, and over-limit warnings pass the underlying issue's
 * messageKey/params through unchanged.
 *
 * Shape and duration items only appear when a known preset is
 * selected (duration only when that preset has a recommended
 * ceiling); generic / custom / unknown selections still get the
 * timeline, text, and cover items. The description item counts the
 * description field as the caption body on caption-only platforms
 * (Instagram / TikTok / Facebook / WhatsApp Status / LinkedIn /
 * Snapchat Spotlight / X / Threads / Kwai / Telegram / Likee),
 * where that
 * is how the copied caption is composed (Pinterest, like YouTube,
 * has separate title and description boxes, so it is not in that
 * list); the over-limit warning
 * still measures the whole copied caption via
 * assessPlatformPublishLimits.
 *
 * The cover item means "ready to download from the current frame",
 * not "already downloaded" — the dialog cannot know whether the
 * user saved a cover earlier. The subtitles item is 'ok' only when
 * the caller reports caption cues (hasSubtitles === true); absent
 * captions are a real publish gap, so undefined counts as missing —
 * still advisory only, it never blocks anything.
 */
export type PlatformPublishReadinessCode =
  | 'timeline'
  | 'shape'
  | 'duration'
  | 'title'
  | 'description'
  | 'hashtags'
  | 'cover'
  | 'subtitles';

export type PlatformPublishReadinessStatus = 'ok' | 'warn' | 'missing';

export interface PlatformPublishReadinessItem {
  code: PlatformPublishReadinessCode;
  status: PlatformPublishReadinessStatus;
  /** i18n key for the user-facing message; params fill its placeholders. */
  messageKey: string;
  params: Record<string, string | number>;
}

export interface PlatformPublishReadinessInput {
  selection: unknown;
  meta?: Partial<PlatformPublishMeta> | null;
  canvas: PlatformPresetCanvas;
  hasTimelineItems: boolean;
  /** True only when caption cues exist for an SRT download. */
  hasSubtitles?: boolean;
}

export interface PlatformPublishReadiness {
  items: PlatformPublishReadinessItem[];
  /** Items with status 'ok'. */
  readyCount: number;
  totalCount: number;
  allReady: boolean;
}

function item(
  code: PlatformPublishReadinessCode,
  status: PlatformPublishReadinessStatus,
  messageKey: string,
  params: Record<string, string | number> = {},
): PlatformPublishReadinessItem {
  return { code, status, messageKey, params };
}

/**
 * Assess publish readiness from the dialog's live state. Hostile
 * input (unknown selection, null meta, NaN canvas, non-boolean
 * timeline flag) degrades to missing/warn items instead of throwing,
 * following the normalize-first pattern of the modules it reuses.
 */
export function assessPlatformPublishReadiness(
  input: PlatformPublishReadinessInput,
): PlatformPublishReadiness {
  const source = (input ?? {}) as Partial<PlatformPublishReadinessInput>;
  const hasTimelineItems = source.hasTimelineItems === true;
  const canvas: PlatformPresetCanvas = source.canvas
    && typeof source.canvas === 'object'
    ? source.canvas
    : { width: Number.NaN, height: Number.NaN };
  const meta = normalizePlatformPublishMeta(source.meta);
  const selected = normalizePlatformSelection(source.selection);
  const preset = selected === GENERIC_PLATFORM_SELECTION
    ? null
    : platformPresetById(selected);
  const limitIssues = assessPlatformPublishLimits(source.selection, meta);
  const limitIssue = (codes: readonly string[]) =>
    limitIssues.find((issue) => codes.includes(issue.code));

  const items: PlatformPublishReadinessItem[] = [];

  items.push(hasTimelineItems
    ? item('timeline', 'ok', '时间线有内容，可以导出。')
    : item('timeline', 'missing', '时间线是空的，先加片段再导出。'));

  if (preset) {
    const presetIssues = assessPlatformPreset(preset, canvas);
    const shapeIssue = presetIssues.find(
      (issue) => issue.code === 'aspect_mismatch' || issue.code === 'canvas_below_target',
    );
    items.push(shapeIssue
      ? item('shape', 'warn', shapeIssue.messageKey, shapeIssue.params)
      : item('shape', 'ok', '画布比例与该平台一致（{ratio}）。', { ratio: preset.ratio }));
    if (preset.maxDurationSeconds !== null) {
      const durationIssue = presetIssues.find(
        (issue) => issue.code === 'duration_over_recommended',
      );
      items.push(durationIssue
        ? item('duration', 'warn', durationIssue.messageKey, durationIssue.params)
        : item('duration', 'ok', '时长在该平台推荐上限 {max} 秒内。',
          { max: preset.maxDurationSeconds }));
    }
  }

  const titleIssue = limitIssue(['title_too_long']);
  if (!meta.title) {
    items.push(item('title', 'missing', '还没填写发布标题。'));
  } else if (titleIssue) {
    items.push(item('title', 'warn', titleIssue.messageKey, titleIssue.params));
  } else {
    items.push(item('title', 'ok', '发布标题已填写。'));
  }

  const descriptionIssue = limitIssue(['description_too_long', 'caption_too_long']);
  if (!meta.description) {
    items.push(item('description', 'missing', '还没填写发布描述。'));
  } else if (descriptionIssue) {
    items.push(item('description', 'warn', descriptionIssue.messageKey, descriptionIssue.params));
  } else {
    items.push(item('description', 'ok', '发布描述已填写。'));
  }

  const hashtagIssue = limitIssue(['too_many_hashtags']);
  const hashtagCount = meta.hashtags.match(/#[^\s#]+/gu)?.length ?? 0;
  if (hashtagCount === 0) {
    items.push(item('hashtags', 'missing', '还没填写标签。'));
  } else if (hashtagIssue) {
    items.push(item('hashtags', 'warn', hashtagIssue.messageKey, hashtagIssue.params));
  } else {
    items.push(item('hashtags', 'ok', '已填写 {count} 个标签。', { count: hashtagCount }));
  }

  items.push(hasTimelineItems
    ? item('cover', 'ok', '封面可从当前帧下载（尚未下载）。')
    : item('cover', 'missing', '还没有可下载的封面，先加片段。'));

  items.push(source.hasSubtitles === true
    ? item('subtitles', 'ok', '字幕文件已就绪，可随视频一起上传。')
    : item('subtitles', 'missing', '还没有字幕，先开启字幕再下载 SRT 文件。'));

  const readyCount = items.filter((entry) => entry.status === 'ok').length;
  return {
    items,
    readyCount,
    totalCount: items.length,
    allReady: readyCount === items.length,
  };
}
