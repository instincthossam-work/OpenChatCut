import { exportMediaExtension, type ExportMediaCodec } from './exportMediaExtension';
import { platformCoverPlan } from './platformCover';
import { platformSubtitlesFilename } from './platformSubtitles';
import { platformPresetById, type PlatformPresetId } from './platformPresets';
import {
  GENERIC_PLATFORM_SELECTION,
  normalizePlatformSelection,
  platformVideoExportBase,
} from './platformSelection';
import {
  normalizePlatformPublishMeta,
  type PlatformPublishMeta,
} from './platformPublishMeta';

/**
 * Publish pack: a plain-text checklist that sits next to the exported
 * video and cover, so publishing is copy-paste instead of re-typing.
 *
 * Pure text building only — the dialog downloads it through the existing
 * downloadBlob helper. The file name follows the video export base
 * ('<base>-<presetId>-publish.txt', generic '<base>-publish.txt') via
 * platformVideoExportBase, so it never stacks suffixes and always sits
 * next to the video/cover it belongs to. Content is an Arabic template:
 * fields the user already filled in (platformPublishMeta) land in the
 * pack as-is, empty fields keep clearly-marked placeholders. When the
 * dialog reports subtitles (options.hasSubtitles), a 'ملف الترجمة:' line
 * names the platform SRT next to the cover line; valid YouTube chapters
 * (options.chaptersText, already validated by platformChapters) append
 * as a paste-ready section after the hashtags, and a typed pinned
 * comment (meta.pinnedComment) appends after that, ready to paste as
 * the first comment and pin. Without any of them, the pack is
 * byte-identical to before. The pinned comment never enters the
 * copied caption — it is a comment, not part of the post text. The only
 * suggested hashtag is the platform's own factual tag (e.g. #Shorts) —
 * no invented marketing claims, prices, or guarantees.
 */
export interface PlatformPublishPack {
  filename: string;
  /** UTF-8 text starting with a BOM so Windows Notepad reads Arabic. */
  content: string;
  videoFilename: string;
  coverFilename: string;
  /** Platform SRT file name, or null when no subtitles were reported. */
  subtitlesFilename: string | null;
  /** Validated YouTube chapter lines, or null when none were reported. */
  chaptersText: string | null;
  /** Normalized pinned comment, or null when none was typed. */
  pinnedComment: string | null;
  presetId: PlatformPresetId | null;
}

export interface PlatformPublishPackCanvas {
  width: number;
  height: number;
  durationSeconds?: number;
}

// Display names for the text file; preset.label is an i18n key and two of
// them carry Chinese, which does not belong in an Arabic publish sheet.
const PLATFORM_LABELS: Record<PlatformPresetId, string> = {
  'youtube-shorts': 'YouTube Shorts',
  'instagram-reels': 'Instagram Reels',
  tiktok: 'TikTok',
  'facebook-reels': 'Facebook Reels',
  'whatsapp-status': 'WhatsApp Status',
  linkedin: 'LinkedIn',
  'snapchat-spotlight': 'Snapchat Spotlight',
  'x-video': 'X (Twitter)',
  threads: 'Threads',
  kwai: 'Kwai',
  pinterest: 'Pinterest',
  telegram: 'Telegram',
  likee: 'Likee',
  'facebook-feed': 'Facebook Feed',
  youtube: 'YouTube',
};

// Only the platform's own factual tag; surfaces without one get none
// (Facebook Feed / YouTube, WhatsApp Status, which has no hashtag
// system at all, LinkedIn, where hashtags exist but '#LinkedIn'
// is not a discovery norm, Snapchat Spotlight, where discovery
// runs on content topics rather than a platform tag, X, where
// '#X'/'#Twitter' is not a discovery norm either, and Threads,
// where a suggested tag would consume the post's single topic-tag
// slot, Kwai, where '#Kwai' is not a discovery norm (a handful
// of specific topic tags is the guidance), and Pinterest, where
// discovery is search/keyword based and hashtags have been treated
// as plain search words since 2023 — '#Pinterest' adds nothing a
// keyword in the title/description does not, and Telegram, where
// channel discovery runs on links/search and '#Telegram' is not a
// discovery norm, and Likee, where '#Likee' is not a discovery
// norm either (specific topic tags are the guidance) — the user's
// own tags still pass through in all cases).
const PLATFORM_HASHTAGS: Partial<Record<PlatformPresetId, string>> = {
  'youtube-shorts': '#Shorts',
  'instagram-reels': '#Reels',
  tiktok: '#TikTok',
  'facebook-reels': '#Reels',
};

/**
 * The one hashtag merge both outputs share: the platform's factual tag
 * first, unless the user already typed it (any case), then the user's
 * canonical tags. The pack adds a placeholder when this comes back
 * tag-less for the user; the copied caption uses it as-is.
 */
function mergedPublishHashtagLine(
  hashtag: string | undefined,
  userTags: string[],
): string {
  return [
    ...(hashtag && !userTags.some((tag) => tag.toLowerCase() === hashtag.toLowerCase())
      ? [hashtag]
      : []),
    ...userTags,
  ].join(' ');
}

/**
 * Ready-to-paste caption for the platform's own post box: title, blank
 * line, description, blank line, hashtag line (platform tag first, via
 * the same merge as the pack). Empty fields drop out cleanly — no
 * leading/trailing or doubled blank lines, and no placeholders: what
 * copies is only what the user typed (plus the platform tag). All
 * fields empty returns '' so the dialog can disable the copy button.
 */
export function buildPublishCaptionText(
  selection: unknown,
  meta?: Partial<PlatformPublishMeta> | null,
): string {
  const selected = normalizePlatformSelection(selection);
  const preset = selected === GENERIC_PLATFORM_SELECTION
    ? null
    : platformPresetById(selected);
  const filled = normalizePlatformPublishMeta(meta);
  const userTags = filled.hashtags ? filled.hashtags.split(' ') : [];
  const hashtagLine = mergedPublishHashtagLine(
    preset ? PLATFORM_HASHTAGS[preset.id] : undefined,
    userTags,
  );
  // A lone platform tag with nothing typed is not a caption.
  const hasTypedField = Boolean(filled.title || filled.description || userTags.length);
  if (!hasTypedField) return '';
  return [filled.title, filled.description, hashtagLine]
    .filter((part) => part.length > 0)
    .join('\n\n');
}

export function platformPublishPack(
  base: string,
  selection: unknown,
  codec: ExportMediaCodec | string,
  canvas: PlatformPublishPackCanvas,
  meta?: Partial<PlatformPublishMeta> | null,
  options?: { hasSubtitles?: boolean; chaptersText?: string },
): PlatformPublishPack {
  const selected = normalizePlatformSelection(selection);
  const preset = selected === GENERIC_PLATFORM_SELECTION
    ? null
    : platformPresetById(selected);
  const exportBase = platformVideoExportBase(base, selection);
  const cover = platformCoverPlan(base, selection, canvas);
  const videoFilename = `${exportBase}.${exportMediaExtension('video', codec as ExportMediaCodec)}`;
  const duration = typeof canvas?.durationSeconds === 'number'
    && Number.isFinite(canvas.durationSeconds) && canvas.durationSeconds > 0
    ? Math.round(canvas.durationSeconds)
    : 0;
  const hashtag = preset ? PLATFORM_HASHTAGS[preset.id] : undefined;
  // Filled meta replaces the placeholders; without meta (or with empty
  // fields) the pack is byte-identical to the placeholder template.
  const filled = normalizePlatformPublishMeta(meta);
  const userTags = filled.hashtags ? filled.hashtags.split(' ') : [];
  const hashtagLine = userTags.length === 0
    ? (hashtag ? `${hashtag} [أضف هاشتاجاتك هنا]` : '[أضف هاشتاجاتك هنا]')
    : mergedPublishHashtagLine(hashtag, userTags);
  const subtitlesFilename = options?.hasSubtitles === true
    ? platformSubtitlesFilename(base, selection)
    : null;
  const chaptersText = typeof options?.chaptersText === 'string'
    && options.chaptersText.trim().length > 0
    ? options.chaptersText.trim()
    : null;
  // Already normalized (trimmed, capped, controls stripped) with the
  // rest of the meta; empty means no section, byte-identical pack.
  const pinnedComment = filled.pinnedComment.length > 0
    ? filled.pinnedComment
    : null;
  const lines = [
    'حزمة النشر',
    '',
    `المنصة: ${preset ? PLATFORM_LABELS[preset.id] : 'عام (بدون منصة محددة)'}`,
    `ملف الفيديو: ${videoFilename}`,
    `ملف الغلاف: ${cover.filename}`,
    ...(subtitlesFilename ? [`ملف الترجمة: ${subtitlesFilename}`] : []),
    preset
      ? `الأبعاد المستهدفة: ${preset.width}×${preset.height} (${preset.ratio})`
      : `أبعاد الكانفس: ${cover.width}×${cover.height}`,
    `المدة: ${duration} ثانية`,
    '',
    'العنوان:',
    filled.title || '[اكتب العنوان هنا]',
    '',
    'الوصف:',
    filled.description || '[اكتب الوصف هنا]',
    '',
    'الهاشتاجات:',
    hashtagLine,
    ...(chaptersText
      ? ['', 'فصول يوتيوب (انسخها في الوصف):', chaptersText]
      : []),
    ...(pinnedComment
      ? ['', 'تعليق مثبّت (انسخه وثبّته بعد النشر):', pinnedComment]
      : []),
    '',
  ];
  return {
    filename: `${exportBase}-publish.txt`,
    content: `\uFEFF${lines.join('\n')}`,
    videoFilename,
    coverFilename: cover.filename,
    subtitlesFilename,
    chaptersText,
    pinnedComment,
    presetId: preset?.id ?? null,
  };
}
