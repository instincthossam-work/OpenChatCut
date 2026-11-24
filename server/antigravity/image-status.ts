// Synchronous cache of whether the local Antigravity CLI (agy) can serve image
// generation: installed, a supported version, and logged in. keystore.computeCaps()
// is synchronous, so it reads this cache; the probe itself (spawning `agy models`)
// is registered by the agy image provider and runs in the background.
// This module deliberately imports only the import-free probe policy so
// keystore.ts can depend on it without pulling the Antigravity process plumbing
// into every keystore user.
import { AGY_PROBE_CACHE_TTL_MS, AGY_PROBE_MIN_INTERVAL_MS } from './probe-policy.ts';

export interface AgyImageStatus {
  readonly installed: boolean;
  readonly loggedIn: boolean;
  readonly version: string | null;
  readonly error?: string;
  readonly checkedAt: number;
}

const STALE_AFTER_MS = AGY_PROBE_CACHE_TTL_MS;

type AgyImageStatusProbe = (request: { readonly refresh: boolean }) => Promise<Omit<AgyImageStatus, 'checkedAt'>>;

let status: AgyImageStatus = { installed: false, loggedIn: false, version: null, checkedAt: 0 };
let refresher: AgyImageStatusProbe | null = null;
let inflight: Promise<AgyImageStatus> | null = null;

/** `refresh` is true for client-requested re-checks, so the probe may bypass its own (rate-limited) cache. */
export function registerAgyImageStatusRefresher(probe: AgyImageStatusProbe): void {
  refresher = probe;
}

export function setAgyImageStatus(next: Omit<AgyImageStatus, 'checkedAt'>): void {
  status = { ...next, checkedAt: Date.now() };
}

/** Re-probe agy (deduplicated). Without a registered probe the cache is returned unchanged. */
export function refreshAgyImageStatus(refresh = false): Promise<AgyImageStatus> {
  if (!refresher) return Promise.resolve(status);
  inflight ??= refresher({ refresh })
    .then((next) => { setAgyImageStatus(next); return status; })
    .catch((error: unknown) => {
      setAgyImageStatus({
        installed: false, loggedIn: false, version: null,
        error: error instanceof Error ? error.message : String(error),
      });
      return status;
    })
    .finally(() => { inflight = null; });
  return inflight;
}

/**
 * Client-requested refresh (`?refresh=1`): re-probe at most once per interval,
 * so a UI loop cannot turn into a stream of `agy models` network calls.
 */
export function refreshAgyImageStatusThrottled(minIntervalMs = AGY_PROBE_MIN_INTERVAL_MS): Promise<AgyImageStatus> {
  if (!inflight && status.checkedAt && Date.now() - status.checkedAt < minIntervalMs) return Promise.resolve(status);
  return refreshAgyImageStatus(true);
}

/**
 * Await a probe (bounded) when the cache was never filled or is stale, so a
 * caps snapshot taken right after the risk warning is accepted reflects agy.
 * Returns the cached status unchanged when no probe is registered.
 */
export async function ensureAgyImageStatusFresh(timeoutMs = 12_000): Promise<AgyImageStatus> {
  if (!refresher) return status;
  if (!inflight && Date.now() - status.checkedAt <= STALE_AFTER_MS) return status;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<AgyImageStatus>((resolve) => { timer = setTimeout(() => resolve(status), timeoutMs); });
  try {
    return await Promise.race([refreshAgyImageStatus(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Last known status; schedules a background refresh when the cache is stale. */
export function agyImageStatusCached(): AgyImageStatus {
  if (refresher && !inflight && Date.now() - status.checkedAt > STALE_AFTER_MS) void refreshAgyImageStatus();
  return status;
}

/** True when agy is installed and logged in (risk acknowledgement is checked separately). */
export function agyImageReadyCached(): boolean {
  const current = agyImageStatusCached();
  return current.installed && current.loggedIn;
}

/** Test seam. */
export function resetAgyImageStatusForTest(): void {
  status = { installed: false, loggedIn: false, version: null, checkedAt: 0 };
  refresher = null;
  inflight = null;
}
