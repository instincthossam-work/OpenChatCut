import { normalizeBatchSelection } from './platformBatchExport';
import {
  applyPlatformPreset,
  platformPresetById,
  type PlatformPreset,
  type PlatformPresetId,
} from './platformPresets';
import type { PlatformPublishMeta } from './platformPublishMeta';
import {
  platformPublishPack,
  type PlatformPublishPackCanvas,
} from './platformPublishPack';
import { platformVideoExportBase } from './platformSelection';

/**
 * Batch publish packs: one downloadable text file holding the publish
 * pack for every platform ticked in the batch-export checkbox list,
 * instead of downloading each platform's pack one by one.
 *
 * Pure text building only, reusing platformPublishPack per platform —
 * no pack text logic is duplicated here. Each section keeps that
 * platform's own saved meta (title/description/hashtags/pinned
 * comment), its video/cover/subtitles file names, and YouTube
 * chapters land only in the YouTube section (other surfaces have no
 * chapter timestamps to paste). One BOM at the very start so Windows
 * Notepad reads the Arabic; the per-pack BOMs are stripped so they do
 * not show up mid-file.
 *
 * The file name is '<base>-publish-all.txt'. Note that
 * platformVideoExportBase(base, 'generic') returns the base exactly
 * as-is (it does not strip a platform suffix), so the stem is derived
 * through a real preset instead: the first selected preset's export
 * base has any known suffix stripped before its own is added, and
 * removing that one suffix back off yields the clean stem — so a base
 * already ending in '-tiktok' never stacks into
 * '<base>-tiktok-publish-all.txt'.
 */
export interface BatchPublishPack {
  filename: string;
  /** UTF-8 text starting with a single BOM so Windows Notepad reads Arabic. */
  content: string;
  presetIds: PlatformPresetId[];
}

export interface BatchPublishPackInput {
  base: string;
  selected: readonly unknown[];
  canvas: PlatformPublishPackCanvas;
  metaByPreset?: Partial<Record<string, Partial<PlatformPublishMeta> | null>>;
  hasSubtitles?: boolean;
  /** Validated YouTube chapters; passed to the YouTube section only. */
  chaptersText?: string;
}

const SECTION_SEPARATOR = '='.repeat(40);

export function buildBatchPublishPack(
  input: BatchPublishPackInput,
): BatchPublishPack | null {
  const presetIds = normalizeBatchSelection(input.selected);
  if (presetIds.length === 0) return null;
  const packs = presetIds.map((presetId) => {
    const preset = platformPresetById(presetId) as PlatformPreset;
    return platformPublishPack(
      input.base,
      presetId,
      applyPlatformPreset(preset).codec,
      input.canvas,
      input.metaByPreset?.[presetId],
      {
        hasSubtitles: input.hasSubtitles,
        chaptersText: presetId === 'youtube' ? input.chaptersText : undefined,
      },
    );
  });
  const header = [
    'حزم النشر — كل المنصات المحددة',
    '',
    `عدد المنصات: ${presetIds.length}`,
    'ملفات الفيديو:',
    ...packs.map((pack) => `- ${pack.videoFilename}`),
  ].join('\n');
  const sections = packs.map(
    (pack) => pack.content.replace(/^\uFEFF/, '').trimEnd(),
  );
  const content = `\uFEFF${header}\n\n${sections
    .map((section) => `${SECTION_SEPARATOR}\n\n${section}`)
    .join('\n\n')}\n`;
  const firstExportBase = platformVideoExportBase(input.base, presetIds[0]);
  const stem = firstExportBase.slice(0, -(presetIds[0].length + 1));
  return {
    filename: `${stem}-publish-all.txt`,
    content,
    presetIds,
  };
}
