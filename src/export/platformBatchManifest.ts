import { platformBatchAssetsPlan } from './platformBatchAssets';
import {
  estimatePlatformBatchSize,
  formatEstimatedBytes,
} from './platformBatchEstimate';
import {
  buildBatchExportQueue,
  normalizeBatchSelection,
} from './platformBatchExport';
import {
  platformPresetById,
  type PlatformPreset,
  type PlatformPresetId,
} from './platformPresets';
import { platformVideoExportBase } from './platformSelection';

/**
 * Batch delivery manifest: one text checklist naming every file a
 * multi-platform batch will produce — per platform the video, cover
 * and (when captions exist) SRT, plus the combined publish pack —
 * with each video's target size and estimated weight, so uploading
 * to many platforms is ticking boxes instead of hunting downloads.
 *
 * Pure text building only: filenames come from the same planners the
 * downloads themselves use (buildBatchExportQueue,
 * platformBatchAssetsPlan), sizes from estimatePlatformBatchSize, so
 * the manifest can never name a file differently from the real
 * download. The publish-pack name follows buildBatchPublishPack's
 * '<stem>-publish-all.txt' convention. One BOM at the start so
 * Windows Notepad reads the Arabic.
 *
 * Selection semantics match the rest of the batch flow
 * (normalizeBatchSelection): unknown ids dropped, duplicates collapse,
 * PLATFORM_PRESETS order. Empty / all-unknown selection -> null
 * (caller disables the button). A zero/unknown duration simply omits
 * the size estimates instead of printing "~0 B".
 */
export interface BatchManifest {
  filename: string;
  /** UTF-8 text starting with a single BOM so Windows Notepad reads Arabic. */
  content: string;
  presetIds: PlatformPresetId[];
  /** Total files listed (videos + covers + SRTs + publish pack). */
  fileCount: number;
}

export interface BatchManifestInput {
  base: string;
  selected: readonly unknown[];
  canvas: { width: number; height: number };
  cueCount: unknown;
  durationSeconds: unknown;
}

// Display names for the text file; preset.label is an i18n key and two
// of them carry Chinese, which does not belong in an Arabic checklist
// (same table as platformPublishPack).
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

export function buildBatchManifest(
  input: BatchManifestInput,
): BatchManifest | null {
  const source = (input ?? {}) as Partial<BatchManifestInput>;
  const presetIds = normalizeBatchSelection(
    Array.isArray(source.selected) ? source.selected : [],
  );
  if (presetIds.length === 0) return null;
  const base = typeof source.base === 'string' ? source.base : '';
  const canvas = source.canvas ?? { width: 0, height: 0 };
  const queue = buildBatchExportQueue(base, presetIds);
  const assets = platformBatchAssetsPlan({
    base,
    selected: presetIds,
    canvas,
    cueCount: source.cueCount,
  });
  const estimate = estimatePlatformBatchSize({
    selected: presetIds,
    durationSeconds: source.durationSeconds,
  });
  const sizeByPreset = new Map(
    estimate.platforms.map((entry) => [entry.presetId, entry.estimatedBytes]),
  );
  const coverByPreset = new Map(
    assets.covers.map((entry) => [entry.presetId, entry.plan.filename]),
  );
  const subtitlesByPreset = new Map(
    assets.subtitles.map((entry) => [entry.presetId, entry.plan.filename]),
  );
  const hasEstimate = estimate.durationSeconds > 0;
  // Same clean-stem derivation as buildBatchPublishPack: strip the
  // first preset's suffix back off its export base so a base already
  // ending in '-tiktok' never stacks.
  const firstExportBase = platformVideoExportBase(base, presetIds[0]);
  const stem = firstExportBase.slice(0, -(presetIds[0].length + 1));
  const publishPackFilename = `${stem}-publish-all.txt`;
  const fileCount = queue.length + assets.covers.length
    + assets.subtitles.length + 1;

  const lines: string[] = [
    'قائمة تسليم التصدير الجماعي — كل المنصات المحددة',
    '',
    `عدد المنصات: ${presetIds.length}`,
    `عدد الملفات: ${fileCount}`,
  ];
  if (hasEstimate) {
    lines.push(
      `الحجم التقديري الكلي للفيديوهات: ~${formatEstimatedBytes(estimate.totalBytes)} (تقدير بتريت الفيديو بس)`,
    );
  }
  lines.push('', `☐ حزم النشر (الكل في ملف واحد): ${publishPackFilename}`, '');

  for (const item of queue) {
    const preset = platformPresetById(item.presetId) as PlatformPreset;
    lines.push(
      `${PLATFORM_LABELS[item.presetId]} (${preset.ratio} · ${preset.width}×${preset.height})`,
    );
    const bytes = sizeByPreset.get(item.presetId);
    const sizeNote = hasEstimate && bytes
      ? ` (~${formatEstimatedBytes(bytes)})`
      : '';
    lines.push(`  ☐ فيديو: ${item.filename}${sizeNote}`);
    const cover = coverByPreset.get(item.presetId);
    if (cover) lines.push(`  ☐ غلاف: ${cover}`);
    const subtitles = subtitlesByPreset.get(item.presetId);
    if (subtitles) lines.push(`  ☐ ترجمة SRT: ${subtitles}`);
    lines.push('');
  }

  return {
    filename: `${stem}-manifest.txt`,
    content: `\uFEFF${lines.join('\n').trimEnd()}\n`,
    presetIds,
    fileCount,
  };
}
