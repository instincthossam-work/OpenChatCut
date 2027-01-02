// Optional password gate for server deployments (Coolify / VPS).
//
// Local desktop/dev use stays exactly as before: with no
// OPENCHATCUT_ACCESS_PASSWORD set, this gate is disabled and the existing
// loopback trust model is the only authorization. When the password IS set
// (the required configuration for any non-loopback bind — see
// desktop/embedded-server.ts, which refuses to bind publicly without it),
// every request must carry HTTP Basic credentials, except:
//   - GET /healthz          (container/Coolify health checks, no data)
//   - /api/external-mcp/mcp (already authorized by its own Bearer token;
//                            Basic and Bearer cannot share Authorization)
//
// The browser sends Basic credentials automatically on same-origin fetches
// after the first prompt, so the editor UI and its API calls work unchanged.
// This is a single-operator gate, not multi-user auth: put it behind HTTPS
// (Coolify/Traefik terminates TLS) and use a long random password.
//
// Brute-force throttling: failed Basic attempts are counted per client IP
// in a sliding window; reaching the limit locks that IP out (HTTP 429 +
// Retry-After) for the lockout period, during which even the correct
// password is refused from that IP (no password oracle, and attempts during
// lockout do NOT extend it, so an attacker cannot keep the owner locked
// out forever by spamming). A successful login clears the IP's failures.
// Requests with no Basic credentials at all (the browser's first hit
// before the prompt) are challenged with 401 but never counted.
//
// Client IP: the socket address, unless OPENCHATCUT_TRUST_PROXY is enabled,
// in which case the first X-Forwarded-For entry is used. Behind Coolify's
// reverse proxy the socket address is the proxy itself, so without trust
// mode every visitor shares one throttle bucket (an attacker could lock
// the owner out). Only enable trust mode when the app port is reachable
// exclusively through that proxy — otherwise anyone can spoof
// X-Forwarded-For to rotate buckets or frame another IP. This mirrors the
// existing trust model: nothing else in the server reads X-Forwarded-For,
// and editor-auth.ts anchors trust on the configured
// OPENCHATCUT_EDITOR_URL origin instead.
//
// Security headers are set on every response that passes through this
// middleware (and on /healthz, which is mounted before it): nosniff,
// Referrer-Policy, X-Frame-Options SAMEORIGIN (the editor is never framed
// cross-origin; same-origin framing keeps working), the
// Content-Security-Policy below, the audited Permissions-Policy,
// COOP same-origin + COEP credentialless
// (cross-origin isolation, so onnxruntime-web's threaded WASM gets
// SharedArrayBuffer — local ASR and the other WASM workers run
// multi-threaded on the production server, not single-threaded), and
// HSTS only when the request demonstrably arrived over HTTPS (direct TLS
// socket, a Host that matches an https OPENCHATCUT_EDITOR_URL, or — in
// trust-proxy mode — X-Forwarded-Proto: https). Never HSTS on plain-http
// local use.
// COOP same-origin is safe here: nothing relies on window.opener or
// cross-origin postMessage — the OAuth auth URL and every external link
// open with noopener/noreferrer (useCodexSettings.ts, upstreamUpdate.ts,
// target=_blank rel=noreferrer), there are no external iframes, and Vite
// dev/preview already serve the app under COOP same-origin + COEP
// credentialless (server/plugins/cross-origin-isolation.ts). That plugin
// also runs inside the embedded production server, so authorized
// responses already carried both headers; setting them here too covers
// the responses that never reach the plugin (401/429 challenges and
// /healthz) and keeps isolation independent of plugin ordering.
// Permissions-Policy (PERMISSIONS_POLICY below) is allowlist-by-audit:
// microphone/clipboard-write/fullscreen/autoplay stay available to this
// origin only, everything else the editor never touches is denied
// outright — including camera (there is no webcam capture; the voice
// recorder is audio-only, src/audio/recorder.ts).
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import { TLSSocket } from 'node:tls';

export const ACCESS_PASSWORD_ENV = 'OPENCHATCUT_ACCESS_PASSWORD';
export const ACCESS_USER_ENV = 'OPENCHATCUT_ACCESS_USER';
export const AUTH_MAX_FAILURES_ENV = 'OPENCHATCUT_AUTH_MAX_FAILURES';
export const AUTH_WINDOW_MS_ENV = 'OPENCHATCUT_AUTH_WINDOW_MS';
export const AUTH_LOCKOUT_MS_ENV = 'OPENCHATCUT_AUTH_LOCKOUT_MS';
export const TRUST_PROXY_ENV = 'OPENCHATCUT_TRUST_PROXY';

export const DEFAULT_AUTH_MAX_FAILURES = 10;
export const DEFAULT_AUTH_WINDOW_MS = 15 * 60_000;
export const DEFAULT_AUTH_LOCKOUT_MS = 15 * 60_000;
/** Hard cap on tracked client IPs, so failure state cannot grow unbounded. */
export const MAX_TRACKED_AUTH_CLIENTS = 10_000;

export function accessGateEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env[ACCESS_PASSWORD_ENV]?.trim());
}

export const DEFAULT_ACCESS_USER = 'openchatcut';

export interface AccessUserEnvResolution {
  readonly state: 'unset' | 'valid' | 'invalid';
  /**
   * The user name the gate actually expects: the trimmed configured value,
   * or DEFAULT_ACCESS_USER when unset/blank. An invalid value stays
   * effective as-is (no silent fallback) — the resolver only reports it,
   * so a misconfiguration can never quietly open the default account.
   */
  readonly effectiveUser: string;
  /** Why the configured name can never log in; only when state is invalid. */
  readonly invalidReason?: 'colon' | 'control-characters';
}

/**
 * Resolve OPENCHATCUT_ACCESS_USER exactly as the gate reads it (trim,
 * blank = default) and flag names that can never authenticate: Basic
 * credentials are split at the FIRST ':' (see accessGateAuthorized), so
 * a user name containing ':' is unreachable no matter what is typed, and
 * control characters cannot be typed into the browser prompt reliably.
 * Reporting only — runtime behaviour is unchanged for every state.
 */
export function resolveAccessUserEnv(
  env: NodeJS.ProcessEnv = process.env,
): AccessUserEnvResolution {
  const configured = env[ACCESS_USER_ENV]?.trim();
  if (!configured) return { state: 'unset', effectiveUser: DEFAULT_ACCESS_USER };
  if (configured.includes(':')) {
    return { state: 'invalid', effectiveUser: configured, invalidReason: 'colon' };
  }
  let hasControlCharacter = false;
  for (let i = 0; i < configured.length; i += 1) {
    const code = configured.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) { hasControlCharacter = true; break; }
  }
  if (hasControlCharacter) {
    return { state: 'invalid', effectiveUser: configured, invalidReason: 'control-characters' };
  }
  return { state: 'valid', effectiveUser: configured };
}

function secretMatches(actual: string, expected: string): boolean {
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** True only when the gate is enabled AND the request carries its credentials. */
export function accessGateAuthorized(
  req: IncomingMessage,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const password = env[ACCESS_PASSWORD_ENV]?.trim();
  if (!password) return false;
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Basic ')) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(header.slice('Basic '.length), 'base64').toString('utf8');
  } catch {
    return false;
  }
  const sep = decoded.indexOf(':');
  if (sep < 0) return false;
  const user = decoded.slice(0, sep);
  const pass = decoded.slice(sep + 1);
  const expectedUser = resolveAccessUserEnv(env).effectiveUser;
  return secretMatches(user, expectedUser) && secretMatches(pass, password);
}

// --- throttling configuration ----------------------------------------------

export interface AuthThrottleConfig {
  readonly maxFailures: number;
  readonly windowMs: number;
  readonly lockoutMs: number;
  readonly trustProxy: boolean;
}

/**
 * One throttle knob, parsed like parseShutdownTimeoutMs: unset, empty,
 * non-numeric, non-finite or <= 0 falls back to the default (a typo must
 * never disable throttling or crash the gate); valid values are floored
 * and clamped into [min, max]. There is deliberately no "0 = off".
 */
function parseThrottleKnob(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const text = raw?.trim();
  if (!text) return fallback;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0) return fallback;
  return Math.min(Math.max(Math.floor(value), min), max);
}

export type TrustProxyEnvState = 'unset' | 'enabled' | 'disabled' | 'invalid';

export interface TrustProxyEnvResolution {
  readonly state: TrustProxyEnvState;
}

/**
 * Classify OPENCHATCUT_TRUST_PROXY without changing what enables it: only
 * 1/true/yes/on enable proxy trust, 0/false/no/off are an explicit opt-out,
 * unset/blank is the default, and anything else (a typo like "enabled" or
 * "y") is invalid — it silently behaves as disabled at runtime, which
 * behind a reverse proxy puts every visitor in one throttle bucket, so
 * server:check warns on it instead of letting it pass unnoticed. The raw
 * value is never echoed back.
 */
export function resolveTrustProxyEnv(
  env: NodeJS.ProcessEnv = process.env,
): TrustProxyEnvResolution {
  const raw = env[TRUST_PROXY_ENV]?.trim().toLowerCase();
  if (!raw) return { state: 'unset' };
  if (raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on') {
    return { state: 'enabled' };
  }
  if (raw === '0' || raw === 'false' || raw === 'no' || raw === 'off') {
    return { state: 'disabled' };
  }
  return { state: 'invalid' };
}

export function trustProxyEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return resolveTrustProxyEnv(env).state === 'enabled';
}

export function parseAuthThrottleConfig(
  env: NodeJS.ProcessEnv = process.env,
): AuthThrottleConfig {
  return {
    maxFailures: parseThrottleKnob(
      env[AUTH_MAX_FAILURES_ENV], DEFAULT_AUTH_MAX_FAILURES, 1, 1_000),
    windowMs: parseThrottleKnob(
      env[AUTH_WINDOW_MS_ENV], DEFAULT_AUTH_WINDOW_MS, 1_000, 24 * 60 * 60_000),
    lockoutMs: parseThrottleKnob(
      env[AUTH_LOCKOUT_MS_ENV], DEFAULT_AUTH_LOCKOUT_MS, 1_000, 24 * 60 * 60_000),
    trustProxy: trustProxyEnabled(env),
  };
}

function normalizeIp(address: string): string {
  const lower = address.trim().toLowerCase();
  return lower.startsWith('::ffff:') && isIP(lower.slice('::ffff:'.length)) === 4
    ? lower.slice('::ffff:'.length)
    : lower;
}

/**
 * Throttle bucket key for a request. Socket address by default;
 * X-Forwarded-For is honoured ONLY in explicit trust-proxy mode (see the
 * header comment — a spoofable header must never decide lockouts).
 */
export function authClientIp(req: IncomingMessage, trustProxy: boolean): string {
  if (trustProxy) {
    const forwarded = req.headers['x-forwarded-for'];
    const first = (Array.isArray(forwarded) ? forwarded.join(',') : forwarded ?? '')
      .split(',')[0]?.trim();
    if (first && isIP(first)) return normalizeIp(first);
  }
  const remote = req.socket?.remoteAddress;
  return remote ? normalizeIp(remote) : 'unknown';
}

// --- security headers --------------------------------------------------------

/**
 * True when this request demonstrably arrived over HTTPS. Direct TLS
 * socket, or a Host matching an https OPENCHATCUT_EDITOR_URL (the same
 * configured-origin anchor editor-auth.ts uses — Coolify terminates TLS
 * and forwards plain http, so the socket alone would never show https),
 * or X-Forwarded-Proto: https in explicit trust-proxy mode.
 */
function requestArrivedOverHttps(
  req: IncomingMessage,
  env: NodeJS.ProcessEnv,
  trustProxy: boolean,
): boolean {
  if (req.socket instanceof TLSSocket) return true;
  const configured = env.OPENCHATCUT_EDITOR_URL?.trim();
  const host = req.headers.host;
  if (configured && typeof host === 'string' && host) {
    try {
      const url = new URL(configured);
      if (url.protocol === 'https:' && url.host.toLowerCase() === host.toLowerCase()) {
        return true;
      }
    } catch {
      // Invalid configured URL: fall through, never guess https.
    }
  }
  if (trustProxy) {
    const proto = req.headers['x-forwarded-proto'];
    const first = (Array.isArray(proto) ? proto.join(',') : proto ?? '')
      .split(',')[0]?.trim().toLowerCase();
    if (first === 'https') return true;
  }
  return false;
}

/**
 * Content-Security-Policy for the production server (the Vite dev server
 * is not covered — HMR needs its own policy). Every allowance is tied to
 * a real code path; do not widen without one:
 *
 * - script-src 'unsafe-eval': src/template-host.ts compiles user/AI
 *   motion-graphic templates with `new Function` (statically validated
 *   and scope-shadowed, but still eval). Without it every code-backed
 *   template breaks. Tradeoff, stated plainly: this weakens CSP's XSS
 *   mitigation — an injected inline script still cannot run (no
 *   'unsafe-inline' in script-src), but any script that does run may
 *   eval. Removing it requires moving templates to a sandboxed iframe /
 *   QuickJS realm (see template-host.ts header).
 * - script-src 'wasm-unsafe-eval': onnxruntime-web / transformers.js
 *   (local ASR, CLAP, semantic search, Beat This workers) compile WASM.
 * - style-src 'unsafe-inline': React style attributes everywhere, plus
 *   @remotion/google-fonts injects a stylesheet link to
 *   fonts.googleapis.com (Arabic/UI families load at runtime); the font
 *   files themselves come from fonts.gstatic.com (font-src). Bundled
 *   Geist/Cairo/Noto faces are same-origin.
 * - img-src/media-src https: stock previews (Pexels/Pixabay/Unsplash/
 *   Freesound CDNs), template bgImage/Video https URLs, and images in
 *   assistant chat markdown load directly from their https origin.
 *   data:/blob: cover canvas thumbnails, object-URL media and exports.
 * - connect-src stays same-origin (+ data:/blob: for fetch(objectURL)
 *   and fetch(data:...) in media analysis, and api.github.com for the
 *   upstream release check in src/ui/upstreamUpdate.ts — the one direct
 *   external call the browser makes; found by live CSP violation, not
 *   guessed): provider APIs are called by the server, never the
 *   browser, and models load via the same-origin /api/hf-proxy. A direct
 *   browser fetch() of a remote https media URL would be blocked —
 *   media analysis fetches same-origin asset paths.
 * - worker-src blob:: module workers are same-origin chunks, but
 *   onnxruntime's threaded WASM may spawn pthread workers from blob:.
 * - frame-src 'self' blob:: no external iframes exist; blob: keeps any
 *   same-document preview frame working.
 * - frame-ancestors 'self' mirrors X-Frame-Options SAMEORIGIN;
 *   object-src 'none', base-uri/form-action 'self' (forms only submit
 *   same-origin / preventDefault).
 *
 * Header precedence: this middleware setHeader()s first, so a downstream
 * handler that writeHead()s its own Content-Security-Policy wins — the
 * media-dir `sandbox` CSP for SVG documents and the mobile-upload
 * page's own CSP (separate listener, never passes through here) are
 * unaffected.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' data: blob: https://api.github.com",
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

/**
 * Permissions-Policy for the production server. Every entry is tied to
 * the audited feature usage of src/ (re-audit before widening):
 *
 * Allowed for this origin only (`(self)` — no cross-origin frame exists
 * to delegate to, and frame-ancestors 'self' already forbids being
 * framed elsewhere):
 * - microphone: the voice recorder (src/audio/recorder.ts,
 *   getUserMedia({ audio: true })). Still behind the browser's own
 *   per-site permission prompt; this only keeps the feature available.
 * - clipboard-write: copy buttons everywhere (navigator.clipboard
 *   .writeText). clipboard-read is denied below — paste arrives via
 *   onPaste/clipboardData, which this policy does not gate, and no code
 *   calls clipboard.readText (captionCueContextMenu.verify.ts pins it).
 * - fullscreen: the preview player (useTimelineShortcuts.ts).
 * - autoplay: preview playback is user-initiated, but the player calls
 *   play() programmatically; keep it available to this origin.
 *
 * Denied (`()`): camera and display-capture (no webcam/screen capture
 * exists — recorder.ts states both are out of scope), geolocation,
 * payment, usb/serial/hid/midi/gamepad (no device APIs),
 * encrypted-media (no DRM playback), picture-in-picture (the preview
 * deliberately suppresses the native PiP menu, PreviewPanel.tsx),
 * screen-wake-lock, the motion sensors,
 * idle-detection, local-fonts (queryLocalFonts unused — fonts load via
 * FontFace/Google Fonts), publickey-credentials-get and
 * identity-credentials-get (no passkey/federated sign-in in the UI),
 * xr-spatial-tracking, window-management, storage-access,
 * speaker-selection, browsing-topics and
 * interest-cohort (ad-measurement surfaces an editor never needs).
 * Denying a feature the app never calls costs nothing and removes it
 * from any injected script's reach. bluetooth / web-share /
 * ambient-light-sensor / attribution-reporting are deliberately absent:
 * the bundled Chromium does not recognize those names and logs a
 * console warning per response (verified live); all four already
 * require a permission prompt or user gesture by default.
 */
export const PERMISSIONS_POLICY = [
  'microphone=(self)',
  'clipboard-write=(self)',
  'fullscreen=(self)',
  'autoplay=(self)',
  'camera=()',
  'display-capture=()',
  'geolocation=()',
  'clipboard-read=()',
  'payment=()',
  'usb=()',
  'serial=()',
  'hid=()',
  'midi=()',
  'gamepad=()',
  'encrypted-media=()',
  'picture-in-picture=()',
  'screen-wake-lock=()',
  'accelerometer=()',
  'gyroscope=()',
  'magnetometer=()',
  'idle-detection=()',
  'local-fonts=()',
  'publickey-credentials-get=()',
  'identity-credentials-get=()',
  'xr-spatial-tracking=()',
  'window-management=()',
  'storage-access=()',
  'speaker-selection=()',
  'browsing-topics=()',
  'interest-cohort=()',
].join(', ');

export function securityHeadersFor(
  req: IncomingMessage,
  env: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    // Cross-origin isolation for threaded WASM (see header comment).
    // Downstream handlers that writeHead() their own headers still win
    // per-header (e.g. the SVG `sandbox` CSP); these two simply ride
    // along on those responses too, which is harmless — an SVG document
    // is not a browsing context that needs an opener. The mobile-upload
    // page is a separate listener that never passes through here.
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'credentialless',
    'Permissions-Policy': PERMISSIONS_POLICY,
  };
  if (requestArrivedOverHttps(req, env, trustProxyEnabled(env))) {
    // No includeSubDomains: other subdomains of the owner's domain are
    // not this app's to pin to https.
    headers['Strict-Transport-Security'] = 'max-age=31536000';
  }
  return headers;
}

function applySecurityHeaders(
  req: IncomingMessage,
  res: ServerResponse,
  env: NodeJS.ProcessEnv,
): void {
  if (res.headersSent) return;
  for (const [name, value] of Object.entries(securityHeadersFor(req, env))) {
    res.setHeader(name, value);
  }
}

// --- the gate ----------------------------------------------------------------

function gateExempt(req: IncomingMessage): boolean {
  const pathname = (req.url ?? '/').split('?')[0];
  if (pathname === '/healthz' && (req.method === 'GET' || req.method === 'HEAD')) return true;
  if (pathname === '/api/external-mcp/mcp') return true;
  return false;
}

interface AuthClientState {
  failures: number[];
  lockedUntil: number;
}

export interface AccessGateOptions {
  /** Env source; a function is re-read per request (default: process.env). */
  readonly env?: NodeJS.ProcessEnv | (() => NodeJS.ProcessEnv);
  /** Injectable clock for tests (default: Date.now). */
  readonly now?: () => number;
  /** Cap on tracked client IPs (default: MAX_TRACKED_AUTH_CLIENTS). */
  readonly maxTrackedClients?: number;
  /** Lockout log sink (default: console.warn). Never receives credentials. */
  readonly log?: (message: string) => void;
}

export interface AccessGate {
  readonly middleware: (
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) => void;
  /** Number of client IPs currently tracked (observability/tests). */
  trackedClientCount(): number;
}

export function createAccessGate(options: AccessGateOptions = {}): AccessGate {
  const resolveEnv = (): NodeJS.ProcessEnv => {
    if (typeof options.env === 'function') return options.env();
    return options.env ?? process.env;
  };
  const now = options.now ?? Date.now;
  const maxTracked = Math.max(1, Math.floor(options.maxTrackedClients
    ?? MAX_TRACKED_AUTH_CLIENTS));
  const log = options.log ?? ((message: string) => console.warn(message));
  // Insertion-ordered: oldest first, refreshed on each recorded failure.
  const clients = new Map<string, AuthClientState>();

  /** Drop expired lockouts/failures; returns the live entry, if any. */
  function liveEntry(ip: string, at: number, windowMs: number): AuthClientState | undefined {
    const entry = clients.get(ip);
    if (!entry) return undefined;
    if (entry.lockedUntil > at) return entry;
    entry.lockedUntil = 0;
    entry.failures = entry.failures.filter((t) => t > at - windowMs);
    if (entry.failures.length === 0) {
      clients.delete(ip);
      return undefined;
    }
    return entry;
  }

  function pruneExpired(at: number, windowMs: number): void {
    for (const ip of [...clients.keys()]) liveEntry(ip, at, windowMs);
  }

  function makeRoom(at: number, windowMs: number): void {
    if (clients.size < maxTracked) return;
    pruneExpired(at, windowMs);
    // Still full: evict oldest unlocked first; only if every tracked
    // client is locked do we evict a locked one (bounded memory wins).
    for (const pass of [false, true]) {
      for (const [ip, entry] of clients) {
        if (clients.size < maxTracked) return;
        if ((entry.lockedUntil > at) === pass) clients.delete(ip);
      }
    }
  }

  function rejectLockedOut(
    req: IncomingMessage,
    res: ServerResponse,
    retryAfterSeconds: number,
  ): void {
    req.resume();
    // No WWW-Authenticate on 429: the browser must stop re-prompting (and
    // stop resending the same credentials) until the lockout expires.
    res.writeHead(429, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Retry-After': String(retryAfterSeconds),
    });
    res.end(JSON.stringify({ error: 'too many authentication attempts' }));
  }

  function middleware(req: IncomingMessage, res: ServerResponse, next: () => void): void {
    const env = resolveEnv();
    // Every response through here carries the baseline headers, including
    // authorized pass-throughs (setHeader merges with downstream
    // writeHead; downstream wins on a name clash) and the exempt MCP
    // route. /healthz is mounted before the gate and adds its own.
    applySecurityHeaders(req, res, env);
    if (!accessGateEnabled(env) || gateExempt(req)) {
      next();
      return;
    }
    const config = parseAuthThrottleConfig(env);
    const ip = authClientIp(req, config.trustProxy);
    const at = now();
    const entry = liveEntry(ip, at, config.windowMs);
    if (entry && entry.lockedUntil > at) {
      // Locked: refuse everything from this IP, correct password
      // included, and never extend the lockout.
      rejectLockedOut(req, res, Math.max(1, Math.ceil((entry.lockedUntil - at) / 1000)));
      return;
    }
    if (accessGateAuthorized(req, env)) {
      clients.delete(ip);
      next();
      return;
    }
    const header = req.headers.authorization;
    if (typeof header === 'string' && header.startsWith('Basic ')) {
      // A presented-but-wrong credential is a guess; count it. (A missing
      // header is just the browser's first hit — challenged, not counted.)
      let state = entry;
      if (!state) {
        makeRoom(at, config.windowMs);
        state = { failures: [], lockedUntil: 0 };
      } else {
        clients.delete(ip); // refresh eviction order below
      }
      state.failures.push(at);
      clients.set(ip, state);
      if (state.failures.length >= config.maxFailures) {
        state.failures = [];
        state.lockedUntil = at + config.lockoutMs;
        log(`[access-gate] too many failed login attempts from ${ip}; `
          + `locked out for ${Math.round(config.lockoutMs / 1000)}s`);
        rejectLockedOut(req, res, Math.max(1, Math.ceil(config.lockoutMs / 1000)));
        return;
      }
    }
    req.resume();
    res.writeHead(401, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'WWW-Authenticate': 'Basic realm="OpenChatCut", charset="UTF-8"',
    });
    res.end(JSON.stringify({ error: 'authentication required' }));
  }

  return { middleware, trackedClientCount: () => clients.size };
}

const defaultGate = createAccessGate();

/** Connect-style middleware; mount before every other route. */
export const accessGateMiddleware = defaultGate.middleware;

/**
 * Liveness probe for Docker/Coolify: no auth, no data, no side effects.
 * While a graceful shutdown drain is running (`isShuttingDown` returns
 * true) it answers 503 instead, so the proxy/health checker stops routing
 * new work to this instance while in-flight requests finish. Omitting the
 * callback keeps the original always-200 behaviour.
 */
export function healthzMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
  isShuttingDown?: () => boolean,
): void {
  const pathname = (req.url ?? '/').split('?')[0];
  if (pathname !== '/healthz' || (req.method !== 'GET' && req.method !== 'HEAD')) {
    next();
    return;
  }
  // Mounted before the gate, so it carries the baseline headers itself
  // (in the writeHead object — no setHeader needed).
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...securityHeadersFor(req),
  };
  if (isShuttingDown?.()) {
    res.writeHead(503, headers);
    res.end(JSON.stringify({ ok: false, service: 'openchatcut', shuttingDown: true }));
    return;
  }
  res.writeHead(200, headers);
  res.end(JSON.stringify({ ok: true, service: 'openchatcut' }));
}
