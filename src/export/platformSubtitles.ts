import { platformVideoExportBase } from './platformSelection';

/**
 * Platform subtitles (SRT) plan for the export dialog's video tab.
 *
 * Subtitles used to be invisible in the publish flow: the SRT lived in
 * its own tab with a generic name, the publish pack never mentioned a
 * subtitles file, and the readiness checklist ignored captions — yet
 * YouTube/Shorts (and most other surfaces) want an .srt upload next to
 * the video. This module only decides the pure parts: the file name,
 * which follows the video export base via platformVideoExportBase
 * ('<base>-<presetId>.srt', generic '<base>.srt', never stacking
 * suffixes) so the subtitles sit next to the video/cover/publish pack
 * they belong to, and whether there are any cues to download at all.
 * The SRT text itself comes from the existing captionsToSrt; the
 * dialog downloads it through the existing downloadBlob helper.
 */
export interface PlatformSubtitlesPlan {
  filename: string;
  /** Sanitized cue count: non-finite / negative / non-number → 0. */
  cueCount: number;
  hasSubtitles: boolean;
}

/** Hostile base (non-string from a hand-edited state) degrades to ''
 * instead of throwing inside platformVideoExportBase's suffix strip. */
function saneBase(base: unknown): string {
  return typeof base === 'string' ? base : '';
}

export function platformSubtitlesFilename(base: string, selection: unknown): string {
  return `${platformVideoExportBase(saneBase(base), selection)}.srt`;
}

export function platformSubtitlesPlan(
  base: string,
  selection: unknown,
  cueCount: unknown,
): PlatformSubtitlesPlan {
  const count = typeof cueCount === 'number' && Number.isFinite(cueCount) && cueCount > 0
    ? Math.floor(cueCount)
    : 0;
  return {
    filename: platformSubtitlesFilename(base, selection),
    cueCount: count,
    hasSubtitles: count > 0,
  };
}
