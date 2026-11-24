// Detected device tier + the user's performance overrides, as a module
// singleton (same pattern as media/qualityPolicy.ts). The last detected tier is
// cached in localStorage so the very first render of a session already uses
// it; detection re-runs once per session in the background. React hooks live in
// usePerformance.ts so non-UI modules can read settings without React.
import { computeDeviceTier, isDeviceTier, type DeviceSignals, type DeviceTier, type DeviceTierResult } from './deviceTier';
import { detectDeviceSignals } from './detectDeviceSignals';
import {
  RECOMMENDED_PERFORMANCE,
  resolvePerformanceSettings,
  sanitizePerformanceOverrides,
  type PerformanceOverrides,
  type PerformanceSettings,
} from './performanceDefaults';

const TIER_KEY = 'cc.deviceTier.v1';
const OVERRIDES_KEY = 'cc.performance.v1';
/** Before anything is known, behave like today's defaults. */
const FALLBACK_TIER: DeviceTier = 'medium';

export interface PerformanceSnapshot {
  readonly detected: DeviceTierResult | null;
  readonly tier: DeviceTier;
  readonly recommended: PerformanceSettings;
  readonly overrides: PerformanceOverrides;
  readonly settings: PerformanceSettings;
}

const listeners = new Set<() => void>();
let detected: DeviceTierResult | null = readCachedTier();
let overrides: PerformanceOverrides = readOverrides();
let snapshot: PerformanceSnapshot = buildSnapshot();
let detection: Promise<void> | null = null;

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) as unknown : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* private mode / quota: keep the in-memory value */ }
}

function readCachedTier(): DeviceTierResult | null {
  const value = readJson(TIER_KEY);
  if (typeof value !== 'object' || value === null) return null;
  const result = value as Partial<DeviceTierResult>;
  return isDeviceTier(result.tier) && isDeviceTier(result.cpu) && isDeviceTier(result.memory)
    && isDeviceTier(result.gpu) ? result as DeviceTierResult : null;
}

function readOverrides(): PerformanceOverrides {
  return sanitizePerformanceOverrides(readJson(OVERRIDES_KEY));
}

function buildSnapshot(): PerformanceSnapshot {
  const tier = detected?.tier ?? FALLBACK_TIER;
  return {
    detected,
    tier,
    recommended: RECOMMENDED_PERFORMANCE[tier],
    overrides,
    settings: resolvePerformanceSettings(tier, overrides),
  };
}

function emit(): void {
  snapshot = buildSnapshot();
  for (const listener of listeners) listener();
}

export function getPerformanceSnapshot(): PerformanceSnapshot {
  return snapshot;
}

/** Effective settings: tier recommendation with the user's overrides on top. */
export function getPerformanceSettings(): PerformanceSettings {
  return snapshot.settings;
}

export function subscribePerformance(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Pin one setting (user choice), or pass undefined to follow the recommendation again. */
export function setPerformanceOverride<K extends keyof PerformanceSettings>(
  key: K,
  value: PerformanceSettings[K] | undefined,
): void {
  const next: PerformanceOverrides = { ...overrides };
  if (value === undefined) delete next[key];
  else next[key] = value;
  overrides = sanitizePerformanceOverrides(next);
  writeJson(OVERRIDES_KEY, Object.keys(overrides).length ? overrides : null);
  emit();
}

export function resetPerformanceToRecommended(): void {
  overrides = {};
  writeJson(OVERRIDES_KEY, null);
  emit();
}

/** Detect once per session (deduplicated); later calls reuse the result. */
export function ensureDeviceTierDetected(
  detect: () => Promise<DeviceSignals> = detectDeviceSignals,
): Promise<void> {
  detection ??= detect()
    .then((signals) => {
      detected = computeDeviceTier(signals);
      writeJson(TIER_KEY, detected);
      emit();
    })
    .catch(() => { /* keep the cached / fallback tier */ });
  return detection;
}

/** Test seam: re-read storage and forget the session's detection. */
export function resetPerformanceStoreForTest(): void {
  detected = readCachedTier();
  overrides = readOverrides();
  detection = null;
  snapshot = buildSnapshot();
}
