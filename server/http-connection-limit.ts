// Explicit cap on simultaneous HTTP connections for the production
// server (desktop/embedded-server.ts) and the LAN mobile-upload server
// (server/mobile-upload-service.ts), companion to server/http-timeouts.ts.
//
// Before this module neither server set server.maxConnections, so Node
// accepted connections without any application-level bound (the property
// reads back undefined; Node documents the default as Infinity). The
// timeouts bound how long a connection may drip headers, but nothing
// bounded how many half-open/slow connections could pile up at once —
// each one holds a socket and buffers, so an unbounded count is a
// memory/file-descriptor exhaustion vector on a small VPS, reachable by
// anyone who can open TCP connections (the access-password gate runs
// only after headers arrive, and the mobile-upload server is on the LAN).
//
// Default 256 for the production server: this is a single-user app, but
// one browser session is not one connection — the editor holds parallel
// asset/API requests (browsers allow ~6 per origin, more across the
// editor + preview + media), long-lived agent-run SSE streams, large
// uploads/downloads, and behind Coolify the Traefik proxy pools its own
// backend connections on top (keep-alive held 100s, see http-timeouts).
// 256 is far above that legitimate total yet small enough that a
// connection flood hits a hard ceiling long before fd/memory limits.
//
// The mobile-upload server gets a smaller default (32): it serves one
// phone page whose uploads run sequentially, so a handful of concurrent
// connections is already generous, and it binds the LAN (0.0.0.0) where
// any device on the network can reach it. The same env override applies
// to both servers when set — an operator who raises the cap raises it
// everywhere, deliberately.
import type { Server } from 'node:http';

export const HTTP_MAX_CONNECTIONS_ENV = 'OPENCHATCUT_HTTP_MAX_CONNECTIONS';

/** Production server default (see module header for the sizing). */
export const DEFAULT_HTTP_MAX_CONNECTIONS = 256;
/** Mobile-upload (LAN) server default: one phone, sequential uploads. */
export const DEFAULT_MOBILE_HTTP_MAX_CONNECTIONS = 32;

/**
 * Hard ceiling for the env override. Above this the cap stops being a
 * guard on a small single-user host, so larger values clamp down to it
 * instead of silently re-opening the unbounded behaviour.
 */
export const MAX_HTTP_MAX_CONNECTIONS = 4_096;

/**
 * Smallest accepted env value. Below this a cap breaks ordinary use
 * (one browser session alone opens several parallel connections), so it
 * is treated as a typo and falls back to the default — which also means
 * the cap cannot be disabled (0 / negative) through the environment.
 */
export const MIN_HTTP_MAX_CONNECTIONS = 8;

function sanitizeFallback(fallback: number): number {
  if (!Number.isFinite(fallback)) return DEFAULT_HTTP_MAX_CONNECTIONS;
  const floored = Math.floor(fallback);
  if (floored < MIN_HTTP_MAX_CONNECTIONS) return DEFAULT_HTTP_MAX_CONNECTIONS;
  return Math.min(floored, MAX_HTTP_MAX_CONNECTIONS);
}

/**
 * Resolve the connection cap from the environment, following the
 * parseHttpTimeouts pattern (server/http-timeouts.ts): unset, empty,
 * non-numeric, non-finite, zero, negative or implausibly small values
 * fall back to `fallback` (a typo must never crash or unguard the
 * server); valid values are floored and clamped to the ceiling.
 *
 * `fallback` is the per-server default (256 production, 32 mobile
 * upload); the env value, when valid, overrides it for both servers.
 */
export type HttpMaxConnectionsEnvState = 'unset' | 'valid' | 'invalid' | 'clamped';

export interface HttpMaxConnectionsEnvResolution {
  readonly envName: string;
  readonly state: HttpMaxConnectionsEnvState;
  /** Cap the server will actually use, after fallback/clamp. */
  readonly effective: number;
  /** Per-server default used when unset/invalid. */
  readonly defaultValue: number;
  /** Floored numeric request when the raw value was a finite number >= 0. */
  readonly requested?: number;
}

export function resolveHttpMaxConnectionsEnv(
  env: NodeJS.ProcessEnv = process.env,
  fallback: number = DEFAULT_HTTP_MAX_CONNECTIONS,
): HttpMaxConnectionsEnvResolution {
  const safeFallback = sanitizeFallback(fallback);
  const base = { envName: HTTP_MAX_CONNECTIONS_ENV, defaultValue: safeFallback };
  const trimmed = env[HTTP_MAX_CONNECTIONS_ENV]?.trim();
  if (!trimmed) return { ...base, state: 'unset', effective: safeFallback };
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) {
    return { ...base, state: 'invalid', effective: safeFallback };
  }
  const floored = Math.floor(value);
  if (floored < MIN_HTTP_MAX_CONNECTIONS) {
    return { ...base, state: 'invalid', effective: safeFallback, requested: floored };
  }
  if (floored > MAX_HTTP_MAX_CONNECTIONS) {
    return { ...base, state: 'clamped', effective: MAX_HTTP_MAX_CONNECTIONS, requested: floored };
  }
  return { ...base, state: 'valid', effective: floored, requested: floored };
}

export function parseHttpMaxConnections(
  env: NodeJS.ProcessEnv = process.env,
  fallback: number = DEFAULT_HTTP_MAX_CONNECTIONS,
): number {
  return resolveHttpMaxConnectionsEnv(env, fallback).effective;
}

/**
 * Apply the connection cap to a server instance. Call before listen().
 * Returns the applied value so callers/tests can assert it.
 *
 * An explicit `maxConnections` (already resolved, e.g. by
 * parseHttpMaxConnections with a per-server fallback) is floored and
 * clamped to the ceiling; a non-finite or sub-1 explicit value falls
 * back to the env-resolved default rather than disabling the cap.
 * Explicit small values below MIN_HTTP_MAX_CONNECTIONS are honoured —
 * the minimum guards the environment, not deliberate code (tests use 2).
 */
export function applyHttpConnectionLimit(
  server: Server,
  maxConnections: number = parseHttpMaxConnections(),
): number {
  const applied = Number.isFinite(maxConnections) && Math.floor(maxConnections) >= 1
    ? Math.min(Math.floor(maxConnections), MAX_HTTP_MAX_CONNECTIONS)
    : parseHttpMaxConnections();
  server.maxConnections = applied;
  return applied;
}
