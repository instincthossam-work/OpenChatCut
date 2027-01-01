import { normalizeBatchSelection } from './platformBatchExport';
import { platformCoverPlan, type PlatformCoverPlan } from './platformCover';
import type { PlatformPresetId } from './platformPresets';
import {
  platformSubtitlesPlan,
  type PlatformSubtitlesPlan,
} from './platformSubtitles';

/**
 * Batch cover + subtitles (SRT) plans for every platform ticked in the
 * batch-export checkbox list.
 *
 * Cover and SRT downloads used to exist only for the single visible
 * platform, so batch-exporting to many platforms meant switching the
 * platform dropdown by hand for each cover/SRT. This module is the pure
 * planning half of the batch versions: it reuses platformCoverPlan /
 * platformSubtitlesPlan per platform — no filename or size logic is
 * duplicated here, so a batch file is named and sized exactly like the
 * same platform's single download (including never stacking a platform
 * suffix the base already carries).
 *
 * Selection semantics match the rest of the batch flow
 * (normalizeBatchSelection): unknown ids are dropped, duplicates
 * collapse, and the result is in PLATFORM_PRESETS order regardless of
 * tick order. Empty / all-unknown selection → empty plans (caller
 * disables the buttons).
 *
 * Subtitles semantics: subtitle plans are returned only when there is
 * at least one cue (the sanitized cueCount from platformSubtitlesPlan
 * is > 0); with no cues the subtitles list is empty while covers are
 * still planned, so the SRT button can key off `subtitles.length`.
 */
export interface BatchCoverAsset {
  presetId: PlatformPresetId;
  plan: PlatformCoverPlan;
}

export interface BatchSubtitlesAsset {
  presetId: PlatformPresetId;
  plan: PlatformSubtitlesPlan;
}

export interface PlatformBatchAssetsPlan {
  presetIds: PlatformPresetId[];
  covers: BatchCoverAsset[];
  subtitles: BatchSubtitlesAsset[];
}

export interface PlatformBatchAssetsInput {
  base: string;
  selected: readonly unknown[];
  canvas: { width: number; height: number };
  cueCount: unknown;
}

export function platformBatchAssetsPlan(
  input: PlatformBatchAssetsInput,
): PlatformBatchAssetsPlan {
  const presetIds = normalizeBatchSelection(input.selected);
  const covers = presetIds.map((presetId) => ({
    presetId,
    plan: platformCoverPlan(input.base, presetId, input.canvas),
  }));
  const subtitles = presetIds
    .map((presetId) => ({
      presetId,
      plan: platformSubtitlesPlan(input.base, presetId, input.cueCount),
    }))
    .filter((entry) => entry.plan.hasSubtitles);
  return { presetIds, covers, subtitles };
}
