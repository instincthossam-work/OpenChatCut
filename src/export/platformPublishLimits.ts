import { platformPresetById, type PlatformPresetId } from './platformPresets';
import {
  GENERIC_PLATFORM_SELECTION,
  normalizePlatformSelection,
} from './platformSelection';
import {
  normalizePlatformPublishMeta,
  type PlatformPublishMeta,
} from './platformPublishMeta';
import { buildPublishCaptionText } from './platformPublishPack';

/**
 * Advisory publish-text limits per platform preset, so over-long text is
 * flagged in the export dialog instead of being truncated or rejected at
 * upload time. Advisory only: nothing here blocks export, copy, or the
 * publish-pack download, and generic/custom selections warn about nothing.
 *
 * Limits are the conservative, well-known platform ceilings (platforms
 * change them without notice, hence "advisory"):
 * - YouTube / Shorts: title 100 characters, description 5000 characters.
 *   More than 60 hashtags in title+description makes YouTube ignore all
 *   of them (only the first 3 are ever shown above the title), so 60 is
 *   the hashtag advisory. Note the dialog's own description cap (5000,
 *   platformPublishMeta) matches this ceiling, so a maxed-out
 *   description plus the appended hashtag line can still exceed it —
 *   which is exactly what this warning catches.
 * - Instagram Reels: caption 2200 characters, at most 30 hashtags.
 * - TikTok: caption 2200 characters; no separate hashtag-count ceiling.
 * - Facebook Reels / Feed: the post-text ceiling is so large (tens of
 *   thousands of characters) that a practical advisory would be noise,
 *   so every limit is null = no advisory.
 * - WhatsApp Status: one caption box, no hashtag system. The caption
 *   ceiling is not officially documented (commonly reported around
 *   700–1024 characters), so 1024 is a conservative advisory ceiling,
 *   and there is no hashtag-count advisory — typed tags are just text.
 * - LinkedIn: one post box, 3000 characters (LinkedIn Help). No
 *   published hashtag-count cap (3–5 is guidance, not a limit), so
 *   hashtagMax is null rather than inventing a warning threshold.
 * - Snapchat Spotlight: one description box, 160 characters
 *   including hashtags/topics (Snap Public Profile API). No
 *   officially published topic-count cap, so hashtagMax is null.
 * - X: one post box, 280 characters on a free account (Premium
 *   long posts allow 25,000, so 280 is the safe advisory). No set
 *   hashtag-count cap (X advises no more than 2 — guidance, not a
 *   limit), so hashtagMax is null.
 * - Threads: one post box, 500 characters. Exactly one topic tag
 *   per post — the first valid tag counts and any extras are inert
 *   plain text — so hashtagMax is 1. (The 10,000-character text
 *   attachment is for text-only posts, so it does not apply here.)
 * - Kwai: one description box. Kwai publishes no caption ceiling,
 *   so 2200 is a conservative advisory mirroring the documented
 *   TikTok/Instagram short-form caption box — a warning past the
 *   peer norm, not a claimed Kwai limit. No published hashtag-count
 *   cap either (a handful of specific tags is the guidance), so
 *   hashtagMax is null rather than inventing a threshold.
 * - Pinterest: separate title and description boxes like YouTube —
 *   title 100 characters, description 800 characters (Pinterest's
 *   Pin specs; the description is not shown in feeds but feeds
 *   relevance). Hashtags are allowed in the description but count
 *   as plain search words, and Pinterest publishes no hashtag-count
 *   cap, so hashtagMax is null.
 * - Telegram: one media caption box, 1024 characters on a free
 *   account (4096 with Premium; Telegram client configuration
 *   defaults, researched 2026-12-31), so 1024 is the safe advisory.
 *   Hashtags are clickable/searchable in Telegram with no published
 *   hashtag-count cap, so hashtagMax is null.
 * - Likee: one description box. Likee publishes no caption ceiling
 *   (researched 2026-12-31; a third-party counter repeats the
 *   Instagram-style 2200/30 figures unverified), so 2200 is a
 *   conservative advisory mirroring the documented TikTok/Instagram
 *   short-form caption box, like Kwai — not a claimed Likee limit.
 *   No published hashtag-count cap either, so hashtagMax is null.
 *
 * Field mapping follows how the text is actually pasted: YouTube and
 * Pinterest have separate title and description boxes, so the title
 * field is checked
 * alone and the description is checked with the hashtag line appended
 * (where the tags land). Caption-only platforms (Instagram, TikTok,
 * Facebook, WhatsApp Status, LinkedIn, Snapchat Spotlight, X,
 * Threads, Kwai, Telegram, Likee) get one caption box, so the exact copied
 * caption — title + description +
 * hashtags, platform tag included, as
 * buildPublishCaptionText produces it — is checked as a whole, and its
 * hashtags are counted in that text (inline tags in the title or
 * description count too, as they do on the platform). Character counts
 * are Unicode code points, so an emoji counts once.
 */
export interface PlatformPublishLimits {
  /** Separate title-box ceiling; null when the platform has none. */
  titleMax: number | null;
  /** Description-box ceiling (hashtag line included); null = none. */
  descriptionMax: number | null;
  /** Whole-caption ceiling for caption-only platforms; null = none. */
  captionMax: number | null;
  /** Hashtag-count ceiling; null = no advisory. */
  hashtagMax: number | null;
}

export const PLATFORM_PUBLISH_LIMITS: Record<PlatformPresetId, PlatformPublishLimits> = {
  'youtube-shorts': { titleMax: 100, descriptionMax: 5000, captionMax: null, hashtagMax: 60 },
  'instagram-reels': { titleMax: null, descriptionMax: null, captionMax: 2200, hashtagMax: 30 },
  tiktok: { titleMax: null, descriptionMax: null, captionMax: 2200, hashtagMax: null },
  'facebook-reels': { titleMax: null, descriptionMax: null, captionMax: null, hashtagMax: null },
  'whatsapp-status': { titleMax: null, descriptionMax: null, captionMax: 1024, hashtagMax: null },
  linkedin: { titleMax: null, descriptionMax: null, captionMax: 3000, hashtagMax: null },
  'snapchat-spotlight': { titleMax: null, descriptionMax: null, captionMax: 160, hashtagMax: null },
  'x-video': { titleMax: null, descriptionMax: null, captionMax: 280, hashtagMax: null },
  threads: { titleMax: null, descriptionMax: null, captionMax: 500, hashtagMax: 1 },
  kwai: { titleMax: null, descriptionMax: null, captionMax: 2200, hashtagMax: null },
  pinterest: { titleMax: 100, descriptionMax: 800, captionMax: null, hashtagMax: null },
  telegram: { titleMax: null, descriptionMax: null, captionMax: 1024, hashtagMax: null },
  likee: { titleMax: null, descriptionMax: null, captionMax: 2200, hashtagMax: null },
  'facebook-feed': { titleMax: null, descriptionMax: null, captionMax: null, hashtagMax: null },
  youtube: { titleMax: 100, descriptionMax: 5000, captionMax: null, hashtagMax: 60 },
};

export type PlatformPublishLimitCode =
  | 'title_too_long'
  | 'description_too_long'
  | 'caption_too_long'
  | 'too_many_hashtags';

export interface PlatformPublishLimitIssue {
  code: PlatformPublishLimitCode;
  field: 'title' | 'description' | 'caption' | 'hashtags';
  actual: number;
  limit: number;
  /** i18n key for the user-facing message; params fill its placeholders. */
  messageKey: string;
  params: Record<string, string | number>;
}

const characterCount = (text: string): number => [...text].length;

const hashtagCount = (text: string): number =>
  text.match(/#[^\s#]+/gu)?.length ?? 0;

function issue(
  code: PlatformPublishLimitCode,
  field: PlatformPublishLimitIssue['field'],
  actual: number,
  limit: number,
  messageKey: string,
): PlatformPublishLimitIssue {
  return { code, field, actual, limit, messageKey, params: { actual, limit } };
}

/**
 * Live-check the typed publish meta against the selected preset's
 * limits. Exactly at a limit passes; only exceeding it warns. Unknown /
 * generic / custom selections return no issues, like the publish pack.
 */
export function assessPlatformPublishLimits(
  selection: unknown,
  meta?: Partial<PlatformPublishMeta> | null,
): PlatformPublishLimitIssue[] {
  const selected = normalizePlatformSelection(selection);
  const preset = selected === GENERIC_PLATFORM_SELECTION
    ? null
    : platformPresetById(selected);
  if (!preset) return [];
  const limits = PLATFORM_PUBLISH_LIMITS[preset.id];
  const filled = normalizePlatformPublishMeta(meta);
  const issues: PlatformPublishLimitIssue[] = [];

  if (limits.titleMax !== null) {
    const actual = characterCount(filled.title);
    if (actual > limits.titleMax) {
      issues.push(issue(
        'title_too_long', 'title', actual, limits.titleMax,
        '发布标题共 {actual} 个字符，超过该平台上限 {limit} 个字符，上传时可能被截断或拒绝。',
      ));
    }
  }
  if (limits.descriptionMax !== null) {
    const description = [filled.description, filled.hashtags]
      .filter((part) => part.length > 0)
      .join('\n\n');
    const actual = characterCount(description);
    if (actual > limits.descriptionMax) {
      issues.push(issue(
        'description_too_long', 'description', actual, limits.descriptionMax,
        '发布描述共 {actual} 个字符，超过该平台上限 {limit} 个字符，上传时可能被截断或拒绝。',
      ));
    }
  }
  // The caption as copied (platform tag included) is the text a
  // caption-only platform receives, so it is what gets measured.
  const caption = buildPublishCaptionText(preset.id, filled);
  if (limits.captionMax !== null) {
    const actual = characterCount(caption);
    if (actual > limits.captionMax) {
      issues.push(issue(
        'caption_too_long', 'caption', actual, limits.captionMax,
        '发布文本共 {actual} 个字符，超过该平台文案上限 {limit} 个字符，上传时可能被截断或拒绝。',
      ));
    }
  }
  if (limits.hashtagMax !== null) {
    // Caption platforms: count in the copied caption. YouTube: count
    // across the title and the description the tags are pasted into.
    const counted = limits.captionMax !== null
      ? caption
      : [filled.title, filled.description, filled.hashtags].join('\n');
    const actual = hashtagCount(counted);
    if (actual > limits.hashtagMax) {
      issues.push(issue(
        'too_many_hashtags', 'hashtags', actual, limits.hashtagMax,
        '标签共 {actual} 个，超过该平台上限 {limit} 个，多余标签可能被忽略或导致发布失败。',
      ));
    }
  }
  return issues;
}
