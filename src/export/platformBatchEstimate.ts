import { normalizeBatchSelection } from './platformBatchExport';
import {
  platformPresetById,
  type PlatformPreset,
  type PlatformPresetId,
} from './platformPresets';

/**
 * Batch export size estimate: how many bytes the ticked platforms will
 * write, before the batch renders one video per platform, so the user
 * can sanity-check disk space / upload size up front.
 *
 * The estimate is exact for the video stream the batch path requests:
 * useExportWorkflow's batch runner applies each preset with
 * applyPlatformPreset (bitrateMode 'custom', customBitrateMbps =
 * preset.bitrateMbps) and passes requestedVideoBitrateBps(...) as the
 * job's requestedVideoBitrate, overriding whatever bitrate / quality
 * mode the single-export dialog had. requestedVideoBitrateBps clamps
 * custom bitrate to 1–80 Mbps and rounds to 0.5 Mbps steps; every
 * preset bitrate (8–16 Mbps, whole numbers) passes through unchanged,
 * so preset.bitrateMbps is precisely the requested video bitrate.
 *
 * It is still a floor estimate, not a promise: audio and container
 * overhead are excluded, and the encoder's variable-bitrate rate
 * control can land above or below the requested target on real
 * content. The dialog copy says "video bitrate only" for this reason.
 *
 * Selection semantics match the rest of the batch flow
 * (normalizeBatchSelection): unknown ids are dropped, duplicates
 * collapse, result in PLATFORM_PRESETS order. Empty / all-unknown
 * selection, or a non-finite / negative / non-number duration,
 * degrades to zero bytes instead of throwing.
 */
export interface PlatformBatchEstimatePlatform {
  presetId: PlatformPresetId;
  /** Preset i18n label key; rendered through t() like the checkboxes. */
  label: string;
  bitrateMbps: number;
  estimatedBytes: number;
}

export interface PlatformBatchEstimate {
  platforms: PlatformBatchEstimatePlatform[];
  totalBytes: number;
  /** Sanitized duration the estimate was computed for (seconds). */
  durationSeconds: number;
}

export interface PlatformBatchEstimateInput {
  selected: readonly unknown[];
  /** Timeline duration; hostile values sanitize to 0. */
  durationSeconds: unknown;
}

function sanitizeDurationSeconds(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? value
    : 0;
}

export function estimatePlatformBatchSize(
  input: PlatformBatchEstimateInput,
): PlatformBatchEstimate {
  const source = (input ?? {}) as Partial<PlatformBatchEstimateInput>;
  const durationSeconds = sanitizeDurationSeconds(source.durationSeconds);
  const presetIds = normalizeBatchSelection(
    Array.isArray(source.selected) ? source.selected : [],
  );
  const platforms = presetIds.map((presetId) => {
    const preset = platformPresetById(presetId) as PlatformPreset;
    return {
      presetId,
      label: preset.label,
      bitrateMbps: preset.bitrateMbps,
      // Mbps is decimal (10^6 bit/s) everywhere in the export pipeline
      // (bitrate.ts), so bytes = Mbps * 1_000_000 / 8 * seconds.
      estimatedBytes: preset.bitrateMbps * 1_000_000 / 8 * durationSeconds,
    };
  });
  return {
    platforms,
    totalBytes: platforms.reduce((sum, entry) => sum + entry.estimatedBytes, 0),
    durationSeconds,
  };
}

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB'] as const;

/**
 * Human size with decimal units (matching the decimal Mbps math: a
 * 10 Mbps, 60 s file is 75,000,000 bytes = "75.0 MB"). One decimal
 * from KB up; whole bytes below that. Non-finite / negative /
 * non-number input formats as "0 B" rather than "NaN MB".
 */
export function formatEstimatedBytes(bytes: unknown): string {
  const value = typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0
    ? bytes
    : 0;
  let amount = value;
  let unitIndex = 0;
  while (unitIndex < BYTE_UNITS.length - 1 && amount >= 1000) {
    amount /= 1000;
    unitIndex += 1;
  }
  // 999.96 KB would round to "1000.0 KB"; promote it to "1.0 MB".
  if (unitIndex > 0 && unitIndex < BYTE_UNITS.length - 1
    && Math.round(amount * 10) >= 10_000) {
    amount /= 1000;
    unitIndex += 1;
  }
  const text = unitIndex === 0 ? String(Math.round(amount)) : amount.toFixed(1);
  return `${text} ${BYTE_UNITS[unitIndex]}`;
}

/**
 * Per-platform size labels ("~75.0 MB") keyed by preset id, for the
 * batch checkbox list: ticking a platform shows what that one file
 * will roughly weigh, not only the batch total under the list. Only
 * platforms in the estimate get a label, and only when the estimate
 * is for a real duration — a zero-duration timeline would label every
 * ticked platform "~0 B", which reads as a promise instead of "no
 * estimate yet", so it yields no labels at all. Hostile estimate
 * shapes degrade to an empty map instead of throwing.
 */
export function batchEstimateSizeLabels(
  estimate: PlatformBatchEstimate,
): ReadonlyMap<PlatformPresetId, string> {
  const labels = new Map<PlatformPresetId, string>();
  const source = (estimate ?? {}) as Partial<PlatformBatchEstimate>;
  if (sanitizeDurationSeconds(source.durationSeconds) === 0) return labels;
  if (!Array.isArray(source.platforms)) return labels;
  for (const entry of source.platforms) {
    if (!entry || typeof entry.presetId !== 'string') continue;
    if (typeof entry.estimatedBytes !== 'number'
      || !Number.isFinite(entry.estimatedBytes)
      || entry.estimatedBytes <= 0) continue;
    labels.set(entry.presetId, `~${formatEstimatedBytes(entry.estimatedBytes)}`);
  }
  return labels;
}
