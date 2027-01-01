// Explicit HTTP timeouts for the production server (desktop/embedded-server.ts)
// and the LAN mobile-upload server (server/mobile-upload-service.ts).
//
// Before this module both servers ran on Node's defaults:
// headersTimeout 60s, requestTimeout 300s, keepAliveTimeout 5s, timeout 0.
// Two of those defaults are wrong for this app:
//
// 1. headersTimeout 60s lets a slowloris client hold a connection for a
//    full minute while dripping header lines. Behind the Coolify/Traefik
//    proxy (or on loopback in the desktop app) complete headers arrive in
//    one burst, so 10s is generous for legitimate clients and cuts the
//    drip window 6x.
//
// 2. requestTimeout 300s cuts legitimate long work: uploads are capped at
//    20 GiB (DEFAULT_UPLOAD_MAX_BYTES in server/r2.ts; 10 GiB for a single
//    mobile-upload POST), so even 1 GiB over a 5 Mbps uplink needs ~28
//    minutes, and agent-run SSE streams (server/agent-runs/sse.ts, no
//    heartbeat) plus long export/render responses routinely exceed five
//    minutes. The default is therefore 0 (disabled): this is a
//    single-user app behind the access password and a reverse proxy, the
//    headers phase is bounded above, and body sizes are bounded by the
//    upload caps. Operators who prefer a hard ceiling can set
//    OPENCHATCUT_HTTP_REQUEST_TIMEOUT_MS.
//
// keepAliveTimeout 5s (Node default) is shorter than Traefik's default
// backend idle-connection timeout (90s), so the proxy can pick a pooled
// connection the server has just closed — the classic keep-alive race
// that surfaces as sporadic 502s. 100s keeps the server side open longer
// than the proxy side, so the proxy always closes first. The cost is
// idle sockets held a bit longer, trivial at single-user scale, and
// graceful shutdown closes idle connections immediately anyway.
//
// server.timeout (socket inactivity) stays 0 explicitly: any finite value
// would kill idle SSE streams (no heartbeat) and paused/slow uploads.
//
// Enforcement caveat (verified live on Node 24): headersTimeout and
// requestTimeout are only checked by a periodic scan every
// connectionsCheckingInterval (Node default 30s), so a 10s headers
// timeout with the default interval can still hold a slowloris
// connection for ~40s. The interval is therefore set to 5s — scanning
// the connection list that often is trivial at this scale, and it bounds
// the real slowloris window to headersTimeout + 5s.
import type { Server } from 'node:http';

export const HTTP_HEADERS_TIMEOUT_ENV = 'OPENCHATCUT_HTTP_HEADERS_TIMEOUT_MS';
export const HTTP_KEEP_ALIVE_TIMEOUT_ENV = 'OPENCHATCUT_HTTP_KEEP_ALIVE_TIMEOUT_MS';
export const HTTP_REQUEST_TIMEOUT_ENV = 'OPENCHATCUT_HTTP_REQUEST_TIMEOUT_MS';

export const DEFAULT_HTTP_HEADERS_TIMEOUT_MS = 10_000;
export const DEFAULT_HTTP_KEEP_ALIVE_TIMEOUT_MS = 100_000;
/** 0 = disabled, deliberately (see module header). */
export const DEFAULT_HTTP_REQUEST_TIMEOUT_MS = 0;

export const MAX_HTTP_HEADERS_TIMEOUT_MS = 120_000;
export const MAX_HTTP_KEEP_ALIVE_TIMEOUT_MS = 600_000;
export const MAX_HTTP_REQUEST_TIMEOUT_MS = 86_400_000; // 24h

/**
 * Smallest accepted positive value. Below this a timeout breaks ordinary
 * requests, so it is treated as a typo and falls back to the default —
 * which also means the headers/keep-alive guards cannot be disabled (0)
 * through the environment.
 */
export const MIN_HTTP_TIMEOUT_MS = 1_000;

/**
 * How often Node scans for requests past their headers/request deadline
 * (Node default 30s). Fixed, not env-tunable: it only bounds how late
 * enforcement lands, and 5s keeps that slack small (see module header).
 */
export const HTTP_CONNECTIONS_CHECKING_INTERVAL_MS = 5_000;

export interface HttpTimeouts {
  headersTimeoutMs: number;
  keepAliveTimeoutMs: number;
  /** 0 = disabled. */
  requestTimeoutMs: number;
  connectionsCheckingIntervalMs: number;
}

export type HttpTimeoutEnvState = 'unset' | 'valid' | 'invalid' | 'clamped' | 'adjusted';

export interface HttpTimeoutEnvResolution {
  readonly envName: string;
  readonly state: HttpTimeoutEnvState;
  /** Value the server will actually use, after fallback/clamp/adjustment. */
  readonly effectiveMs: number;
  readonly defaultMs: number;
  readonly maxMs: number;
  /** Floored numeric request when the raw value was a finite number >= 0. */
  readonly requestedMs?: number;
  /** Effective value before the headers<=request adjustment, when adjusted. */
  readonly adjustedFromMs?: number;
  /** True when an invalid raw value fell back to the default (kept through adjustment). */
  readonly fellBack?: boolean;
}

export interface HttpTimeoutsEnvResolution {
  readonly timeouts: HttpTimeouts;
  readonly headers: HttpTimeoutEnvResolution;
  readonly keepAlive: HttpTimeoutEnvResolution;
  readonly request: HttpTimeoutEnvResolution;
}

function resolveTimeoutMs(
  envName: string,
  raw: string | undefined,
  fallback: number,
  max: number,
  allowZero: boolean,
): HttpTimeoutEnvResolution {
  const base = { envName, defaultMs: fallback, maxMs: max };
  const trimmed = raw?.trim();
  if (!trimmed) return { ...base, state: 'unset', effectiveMs: fallback };
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) {
    return { ...base, state: 'invalid', effectiveMs: fallback, fellBack: true };
  }
  const floored = Math.floor(value);
  if (floored === 0) {
    return allowZero
      ? { ...base, state: 'valid', effectiveMs: 0, requestedMs: 0 }
      : { ...base, state: 'invalid', effectiveMs: fallback, requestedMs: 0, fellBack: true };
  }
  if (floored < MIN_HTTP_TIMEOUT_MS) {
    return { ...base, state: 'invalid', effectiveMs: fallback, requestedMs: floored, fellBack: true };
  }
  if (floored > max) {
    return { ...base, state: 'clamped', effectiveMs: max, requestedMs: floored };
  }
  return { ...base, state: 'valid', effectiveMs: floored, requestedMs: floored };
}

/**
 * Resolve the three timeouts from the environment, following the
 * parseShutdownTimeoutMs pattern (server/graceful-shutdown.ts): unset,
 * empty, non-numeric, non-finite, negative or implausibly small values
 * fall back to the default (a typo must never crash or unguard the
 * server); valid values are floored and clamped to a ceiling.
 *
 * A finite request timeout shorter than the headers timeout clamps the
 * headers timeout down to it — Node expects headers to complete within
 * the request window.
 */
export function resolveHttpTimeoutsEnv(
  env: NodeJS.ProcessEnv = process.env,
): HttpTimeoutsEnvResolution {
  const request = resolveTimeoutMs(
    HTTP_REQUEST_TIMEOUT_ENV,
    env[HTTP_REQUEST_TIMEOUT_ENV],
    DEFAULT_HTTP_REQUEST_TIMEOUT_MS,
    MAX_HTTP_REQUEST_TIMEOUT_MS,
    true,
  );
  let headers = resolveTimeoutMs(
    HTTP_HEADERS_TIMEOUT_ENV,
    env[HTTP_HEADERS_TIMEOUT_ENV],
    DEFAULT_HTTP_HEADERS_TIMEOUT_MS,
    MAX_HTTP_HEADERS_TIMEOUT_MS,
    false,
  );
  if (request.effectiveMs > 0 && headers.effectiveMs > request.effectiveMs) {
    headers = {
      ...headers,
      state: 'adjusted',
      adjustedFromMs: headers.effectiveMs,
      effectiveMs: request.effectiveMs,
    };
  }
  const keepAlive = resolveTimeoutMs(
    HTTP_KEEP_ALIVE_TIMEOUT_ENV,
    env[HTTP_KEEP_ALIVE_TIMEOUT_ENV],
    DEFAULT_HTTP_KEEP_ALIVE_TIMEOUT_MS,
    MAX_HTTP_KEEP_ALIVE_TIMEOUT_MS,
    false,
  );
  return {
    timeouts: {
      headersTimeoutMs: headers.effectiveMs,
      keepAliveTimeoutMs: keepAlive.effectiveMs,
      requestTimeoutMs: request.effectiveMs,
      connectionsCheckingIntervalMs: HTTP_CONNECTIONS_CHECKING_INTERVAL_MS,
    },
    headers,
    keepAlive,
    request,
  };
}

export function parseHttpTimeouts(env: NodeJS.ProcessEnv = process.env): HttpTimeouts {
  return resolveHttpTimeoutsEnv(env).timeouts;
}

/**
 * Apply the timeouts to a server instance. Call before listen().
 * Returns the applied values so callers/tests can assert them.
 */
export function applyHttpTimeouts(
  server: Server,
  timeouts: HttpTimeouts = parseHttpTimeouts(),
): HttpTimeouts {
  server.headersTimeout = timeouts.headersTimeoutMs;
  server.keepAliveTimeout = timeouts.keepAliveTimeoutMs;
  server.requestTimeout = timeouts.requestTimeoutMs;
  // Socket inactivity timeout: explicitly disabled — a finite value would
  // cut idle agent-run SSE streams and slow/paused uploads (see header).
  server.timeout = 0;
  // Present at runtime (Node >= 18) but missing from the installed
  // @types/node Server interface; assign through a narrow cast.
  (server as unknown as { connectionsCheckingInterval: number }).connectionsCheckingInterval =
    timeouts.connectionsCheckingIntervalMs;
  return timeouts;
}
