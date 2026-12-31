import { normalizeBatchSelection } from './platformBatchExport';
import {
  platformPresetById,
  type PlatformPreset,
  type PlatformPresetCanvas,
  type PlatformPresetId,
} from './platformPresets';
import type { PlatformPublishMeta } from './platformPublishMeta';
import {
  assessPlatformPublishReadiness,
  type PlatformPublishReadinessCode,
  type PlatformPublishReadinessItem,
} from './platformPublishReadiness';

/**
 * Batch pre-flight readiness: the single-platform publish-readiness
 * checklist (assessPlatformPublishReadiness) run once per platform
 * ticked in the batch-export checkbox list, so a duration ceiling, a
 * canvas-aspect mismatch, or missing / over-limit publish text on a
 * platform that is NOT currently shown in the dialog surfaces before
 * the batch renders one video per platform — not after.
 *
 * Pure aggregation only: no readiness logic is duplicated here, each
 * platform's items come from assessPlatformPublishReadiness with that
 * platform's own meta (passed in as a map, so this module never reads
 * storage; the caller loads each platform's saved meta and passes the
 * visible platform's live state, like the batch publish pack does).
 * Advisory only, like everything it reuses: nothing here blocks batch
 * export, and hostile input (unknown ids, null meta, NaN canvas or
 * duration) degrades to warn/missing items instead of throwing.
 *
 * Empty / all-unknown selection returns an empty structured result
 * (no platforms, zero totals) rather than the batch publish pack's
 * null: a pack with no platforms has no file to download, but a
 * summary is data the caller iterates and totals over, so the empty
 * shape keeps that code branch-free. The dialog shows nothing extra
 * when the platform list is empty.
 */
export interface PlatformBatchReadinessFailingItem
  extends PlatformPublishReadinessItem {
  /** Short i18n label key naming the item, for compact summaries. */
  labelKey: string;
}

export interface PlatformBatchReadinessPlatform {
  presetId: PlatformPresetId;
  /** Preset i18n label key; rendered through t() like the checkboxes. */
  label: string;
  readyCount: number;
  totalCount: number;
  /** True only when every checklist item is 'ok'. */
  ready: boolean;
  /** Non-'ok' items in checklist order; empty when ready. */
  failing: PlatformBatchReadinessFailingItem[];
}

export interface PlatformBatchReadinessTotals {
  platforms: number;
  /** Platforms with every item 'ok'. */
  fullyReady: number;
  /** Platforms with at least one warn/missing item. */
  withIssues: number;
}

export interface PlatformBatchReadiness {
  platforms: PlatformBatchReadinessPlatform[];
  totals: PlatformBatchReadinessTotals;
}

export interface PlatformBatchReadinessInput {
  selected: readonly unknown[];
  canvas: PlatformPresetCanvas;
  hasTimelineItems: boolean;
  /** True only when caption cues exist for an SRT download. */
  hasSubtitles?: boolean;
  metaByPreset?: Partial<Record<string, Partial<PlatformPublishMeta> | null>>;
}

/** Brief item names; existing dialog labels are reused where they exist. */
const FAILING_ITEM_LABELS: Record<PlatformPublishReadinessCode, string> = {
  timeline: '时间线',
  shape: '画布比例',
  duration: '时长',
  title: '发布标题',
  description: '发布描述',
  hashtags: '发布标签',
  cover: '封面',
  subtitles: '字幕',
};

export function assessPlatformBatchReadiness(
  input: PlatformBatchReadinessInput,
): PlatformBatchReadiness {
  const source = (input ?? {}) as Partial<PlatformBatchReadinessInput>;
  const presetIds = normalizeBatchSelection(
    Array.isArray(source.selected) ? source.selected : [],
  );
  const platforms = presetIds.map((presetId) => {
    const preset = platformPresetById(presetId) as PlatformPreset;
    const readiness = assessPlatformPublishReadiness({
      selection: presetId,
      meta: source.metaByPreset?.[presetId],
      canvas: source.canvas as PlatformPresetCanvas,
      hasTimelineItems: source.hasTimelineItems as boolean,
      hasSubtitles: source.hasSubtitles,
    });
    return {
      presetId,
      label: preset.label,
      readyCount: readiness.readyCount,
      totalCount: readiness.totalCount,
      ready: readiness.allReady,
      failing: readiness.items
        .filter((entry) => entry.status !== 'ok')
        .map((entry) => ({ ...entry, labelKey: FAILING_ITEM_LABELS[entry.code] })),
    };
  });
  const fullyReady = platforms.filter((entry) => entry.ready).length;
  return {
    platforms,
    totals: {
      platforms: platforms.length,
      fullyReady,
      withIssues: platforms.length - fullyReady,
    },
  };
}
