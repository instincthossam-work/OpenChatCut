// One cached, deduplicated and rate-limited `agy models` probe (review M4).
// Settings polls /api/antigravity/status, the model picker reads /models and the
// agy image route re-checks readiness; before this every one of them could spawn
// its own `agy models` network call. Now:
//   - concurrent callers share the in-flight probe;
//   - a success is reused for AGY_PROBE_CACHE_TTL_MS;
//   - a failure, and an explicit refresh, re-probe at most once per
//     AGY_PROBE_MIN_INTERVAL_MS.
import { AGY_PROBE_CACHE_TTL_MS, AGY_PROBE_MIN_INTERVAL_MS } from './probe-policy.ts';

export type AgyProbeResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

interface Settled<T> {
  readonly path: string;
  readonly result: AgyProbeResult<T>;
  readonly at: number;
}

export interface AgyModelsProbeOptions {
  readonly cacheTtlMs?: number;
  readonly minIntervalMs?: number;
  readonly now?: () => number;
}

export class AgyModelsProbe<T> {
  private last: Settled<T> | null = null;
  private inflight: { readonly path: string; readonly promise: Promise<AgyProbeResult<T>> } | null = null;
  private readonly run: (agyPath: string) => Promise<T>;
  private readonly cacheTtlMs: number;
  private readonly minIntervalMs: number;
  private readonly now: () => number;

  constructor(run: (agyPath: string) => Promise<T>, options: AgyModelsProbeOptions = {}) {
    this.run = run;
    this.cacheTtlMs = options.cacheTtlMs ?? AGY_PROBE_CACHE_TTL_MS;
    this.minIntervalMs = options.minIntervalMs ?? AGY_PROBE_MIN_INTERVAL_MS;
    this.now = options.now ?? Date.now;
  }

  /** Cached result for this CLI path (any path when omitted) while still fresh, else null. */
  fresh(agyPath?: string, refresh = false): AgyProbeResult<T> | null {
    const last = this.last;
    if (!last || (agyPath !== undefined && last.path !== agyPath)) return null;
    const ttl = last.result.ok && !refresh ? this.cacheTtlMs : this.minIntervalMs;
    return this.now() - last.at < ttl ? last.result : null;
  }

  /** Last settled result regardless of age (fallback data for best-effort readers). */
  peek(): AgyProbeResult<T> | null {
    return this.last?.result ?? null;
  }

  probe(agyPath: string, options: { readonly refresh?: boolean } = {}): Promise<AgyProbeResult<T>> {
    if (this.inflight?.path === agyPath) return this.inflight.promise;
    const cached = this.fresh(agyPath, options.refresh === true);
    if (cached) return Promise.resolve(cached);
    const promise: Promise<AgyProbeResult<T>> = this.run(agyPath)
      .then((value): AgyProbeResult<T> => ({ ok: true, value }))
      .catch((error: unknown): AgyProbeResult<T> => ({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      }))
      .then((result) => {
        this.last = { path: agyPath, result, at: this.now() };
        return result;
      })
      .finally(() => {
        if (this.inflight?.promise === promise) this.inflight = null;
      });
    this.inflight = { path: agyPath, promise };
    return promise;
  }

  /** Test seam. */
  reset(): void {
    this.last = null;
    this.inflight = null;
  }
}
