import { exportMediaExtension, type ExportMediaCodec } from './exportMediaExtension';
import { platformCoverPlan } from './platformCover';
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
 * pack as-is, empty fields keep clearly-marked placeholders; the only
 * suggested hashtag is the platform's own factual tag (e.g. #Shorts) —
 * no invented marketing claims, prices, or guarantees.
 */
export interface PlatformPublishPack {
  filename: string;
  /** UTF-8 text starting with a BOM so Windows Notepad reads Arabic. */
  content: string;
  videoFilename: string;
  coverFilename: string;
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
  'facebook-feed': 'Facebook Feed',
  youtube: 'YouTube',
};

// Only the platform's own factual tag; surfaces without one get none.
const PLATFORM_HASHTAGS: Partial<Record<PlatformPresetId, string>> = {
  'youtube-shorts': '#Shorts',
  'instagram-reels': '#Reels',
  tiktok: '#TikTok',
  'facebook-reels': '#Reels',
};

export function platformPublishPack(
  base: string,
  selection: unknown,
  codec: ExportMediaCodec | string,
  canvas: PlatformPublishPackCanvas,
  meta?: Partial<PlatformPublishMeta> | null,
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
    : [
      ...(hashtag && !userTags.some((tag) => tag.toLowerCase() === hashtag.toLowerCase())
        ? [hashtag]
        : []),
      ...userTags,
    ].join(' ');
  const lines = [
    'حزمة النشر',
    '',
    `المنصة: ${preset ? PLATFORM_LABELS[preset.id] : 'عام (بدون منصة محددة)'}`,
    `ملف الفيديو: ${videoFilename}`,
    `ملف الغلاف: ${cover.filename}`,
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
    '',
  ];
  return {
    filename: `${exportBase}-publish.txt`,
    content: `\uFEFF${lines.join('\n')}`,
    videoFilename,
    coverFilename: cover.filename,
    presetId: preset?.id ?? null,
  };
}
