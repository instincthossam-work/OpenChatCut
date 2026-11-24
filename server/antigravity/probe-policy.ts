// Shared timing policy for `agy models`, the probe behind every Antigravity
// readiness check (Settings /status, /models, the agy image route). The probe
// is a network call against the user's Google account, so all callers share one
// cache (server/antigravity/models-probe.ts) and one refresh rate limit.
// Deliberately import-free: image-status.ts is imported by keystore.ts.

/** A successful probe (logged in, model list) is trusted for this long. */
export const AGY_PROBE_CACHE_TTL_MS = 5 * 60_000;

/**
 * Minimum spacing between two real probes when the cache cannot answer:
 * after a failed probe, and for client-requested refreshes (`?refresh=1`).
 */
export const AGY_PROBE_MIN_INTERVAL_MS = 30_000;
