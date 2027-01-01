// Graceful shutdown drain for server deployments (Coolify / Docker).
//
// On SIGTERM (redeploy, container stop) the old behaviour cut every
// in-flight request immediately, so an export or upload running at that
// moment died mid-flight. This module instead:
//   1. flips a shared shutdown state (so /healthz starts answering 503 and
//      the proxy stops routing new work here — see server/access-gate.ts),
//   2. stops accepting new connections (server.close),
//   3. closes idle keep-alive connections right away (and keeps closing
//      ones that become idle as their last request finishes),
//   4. waits for active connections to finish, up to a timeout,
//   5. only then forces the rest closed (closeAllConnections).
//
// The timeout must stay below the container stop grace period
// (stop_grace_period in docker-compose.yml, 30s): after that the runtime
// SIGKILLs the process and no drain logic runs at all.
import type { Server } from 'node:http';

export const SHUTDOWN_TIMEOUT_ENV = 'OPENCHATCUT_SHUTDOWN_TIMEOUT_MS';
export const DEFAULT_SHUTDOWN_TIMEOUT_MS = 25_000;
export const MAX_SHUTDOWN_TIMEOUT_MS = 120_000;

export interface ShutdownState {
  /** True once shutdown has begun; never flips back. */
  readonly shuttingDown: boolean;
  /** Begin shutdown. Returns true only for the first caller. */
  begin(): boolean;
}

export function createShutdownState(): ShutdownState {
  let shuttingDown = false;
  return {
    get shuttingDown() {
      return shuttingDown;
    },
    begin() {
      if (shuttingDown) return false;
      shuttingDown = true;
      return true;
    },
  };
}

/**
 * Drain timeout from OPENCHATCUT_SHUTDOWN_TIMEOUT_MS.
 * Unset/empty, non-numeric, non-finite or negative values fall back to the
 * 25s default (a typo must never crash or hang shutdown); valid values are
 * floored and clamped to 0..120000. 0 means "force immediately".
 */
export function parseShutdownTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env[SHUTDOWN_TIMEOUT_ENV]?.trim();
  if (!raw) return DEFAULT_SHUTDOWN_TIMEOUT_MS;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return DEFAULT_SHUTDOWN_TIMEOUT_MS;
  return Math.min(Math.floor(value), MAX_SHUTDOWN_TIMEOUT_MS);
}

export interface GracefulCloseResult {
  /** True when the timeout expired and connections were forced closed. */
  readonly forced: boolean;
}

// One drain per server: a second closeServerGracefully call (concurrent or
// after completion) returns the SAME promise/result instead of calling
// server.close() again. Callers that want to force-exit sooner (a second
// SIGTERM) do so at the process level, not through here.
const drains = new WeakMap<Server, Promise<GracefulCloseResult>>();

function sanitizeTimeoutMs(timeoutMs: number): number {
  if (!Number.isFinite(timeoutMs) || timeoutMs < 0) return DEFAULT_SHUTDOWN_TIMEOUT_MS;
  return Math.min(Math.floor(timeoutMs), MAX_SHUTDOWN_TIMEOUT_MS);
}

/**
 * Drain `server`: begin `state`, stop new connections, close idle ones,
 * wait for active ones up to `timeoutMs`, then force-close the remainder.
 * Never hangs: a server that is not running (ERR_SERVER_NOT_RUNNING) counts
 * as already closed with forced=false, and after forcing, resolution does
 * not wait indefinitely for the close callback.
 */
export function closeServerGracefully(
  server: Server,
  state: ShutdownState,
  timeoutMs: number,
): Promise<GracefulCloseResult> {
  const existing = drains.get(server);
  if (existing) return existing;
  const drain = drainServer(server, state, sanitizeTimeoutMs(timeoutMs));
  drains.set(server, drain);
  return drain;
}

function drainServer(
  server: Server,
  state: ShutdownState,
  timeoutMs: number,
): Promise<GracefulCloseResult> {
  state.begin();
  return new Promise<GracefulCloseResult>((resolve) => {
    let settled = false;
    let forced = false;
    let forceTimer: ReturnType<typeof setTimeout> | undefined;
    let idleTimer: ReturnType<typeof setInterval> | undefined;
    let giveUpTimer: ReturnType<typeof setTimeout> | undefined;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (forceTimer) clearTimeout(forceTimer);
      if (idleTimer) clearInterval(idleTimer);
      if (giveUpTimer) clearTimeout(giveUpTimer);
      resolve({ forced });
    };

    const closeIdle = () => {
      if (typeof server.closeIdleConnections === 'function') {
        server.closeIdleConnections();
      }
    };

    // Stop accepting new connections; the callback fires once every
    // remaining connection has ended. ERR_SERVER_NOT_RUNNING (never
    // listened, or already closed) is a successful close, not a failure.
    server.close((err) => {
      if (err && (err as NodeJS.ErrnoException).code !== 'ERR_SERVER_NOT_RUNNING') {
        // Any other close error still means the server is done accepting;
        // report what happened via `forced` and never hang the caller.
      }
      finish();
    });

    // Idle keep-alive sockets must not hold the drain open — neither the
    // ones idle now nor ones that go idle when their request completes.
    closeIdle();
    idleTimer = setInterval(closeIdle, 100);
    idleTimer.unref?.();

    forceTimer = setTimeout(() => {
      forced = true;
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      // closeAllConnections should trigger the close callback promptly;
      // resolve anyway after a short grace so shutdown can never hang.
      giveUpTimer = setTimeout(finish, 1_000);
    }, timeoutMs);
  });
}
