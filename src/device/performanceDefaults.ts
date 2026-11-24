// Tier-driven performance DEFAULTS (pure). A value the user set always wins:
// overrides are stored separately and only the keys the user touched are
// present, so "reset to recommended" is simply dropping them.
import type { DeviceTier } from './deviceTier';

/**
 * Preview proxy profile sent to /api/preview-proxy:
 *  - standard: proxy only sources above 1920x1080 (or long-GOP / odd codecs), capped at 1080p;
 *  - lite: also proxy sources at 1080p and up, encoded with a 720p short edge.
 * Applies only while the preview-source mode is 'auto'/'proxy' (an explicit
 * 'original' choice, or master quality in 'auto', still previews the original).
 */
export type PreviewProxyProfile = 'standard' | 'lite';

/** Timeline waveform drawing density. */
export type TimelineDetail = 'low' | 'standard';

export interface PerformanceSettings {
  readonly previewProxyProfile: PreviewProxyProfile;
  readonly timelineDetail: TimelineDetail;
  /** Parallel background analysis jobs (dashboard thumbnails, loudness decode). */
  readonly backgroundConcurrency: number;
}

export type PerformanceOverrides = { -readonly [K in keyof PerformanceSettings]?: PerformanceSettings[K] };

export const MIN_BACKGROUND_CONCURRENCY = 1;
export const MAX_BACKGROUND_CONCURRENCY = 4;

export const RECOMMENDED_PERFORMANCE: Readonly<Record<DeviceTier, PerformanceSettings>> = {
  low: { previewProxyProfile: 'lite', timelineDetail: 'low', backgroundConcurrency: 1 },
  medium: { previewProxyProfile: 'standard', timelineDetail: 'standard', backgroundConcurrency: 2 },
  high: { previewProxyProfile: 'standard', timelineDetail: 'standard', backgroundConcurrency: 3 },
};

function validConcurrency(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
    && value >= MIN_BACKGROUND_CONCURRENCY && value <= MAX_BACKGROUND_CONCURRENCY;
}

/** Keep only well-formed override keys (stored JSON may be stale or hand-edited). */
export function sanitizePerformanceOverrides(raw: unknown): PerformanceOverrides {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const value = raw as Record<string, unknown>;
  const out: PerformanceOverrides = {};
  if (value.previewProxyProfile === 'standard' || value.previewProxyProfile === 'lite') {
    out.previewProxyProfile = value.previewProxyProfile;
  }
  if (value.timelineDetail === 'low' || value.timelineDetail === 'standard') {
    out.timelineDetail = value.timelineDetail;
  }
  if (validConcurrency(value.backgroundConcurrency)) out.backgroundConcurrency = value.backgroundConcurrency;
  return out;
}

/** Recommended values for the tier, with every user override applied on top. */
export function resolvePerformanceSettings(
  tier: DeviceTier,
  overrides: PerformanceOverrides = {},
): PerformanceSettings {
  return { ...RECOMMENDED_PERFORMANCE[tier], ...sanitizePerformanceOverrides(overrides) };
}

/** Waveform columns for a clip `widthPx` wide: one bar per 2 px (standard) or 4 px (low). */
export function waveformColumns(widthPx: number, detail: TimelineDetail = 'standard'): number {
  const [pxPerColumn, maxColumns] = detail === 'low' ? [4, 600] : [2, 2000];
  return Math.max(1, Math.min(maxColumns, Math.floor(widthPx / pxPerColumn)));
}
