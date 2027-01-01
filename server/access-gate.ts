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
import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const ACCESS_PASSWORD_ENV = 'OPENCHATCUT_ACCESS_PASSWORD';
export const ACCESS_USER_ENV = 'OPENCHATCUT_ACCESS_USER';

export function accessGateEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env[ACCESS_PASSWORD_ENV]?.trim());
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
  const expectedUser = env[ACCESS_USER_ENV]?.trim() || 'openchatcut';
  return secretMatches(user, expectedUser) && secretMatches(pass, password);
}

function gateExempt(req: IncomingMessage): boolean {
  const pathname = (req.url ?? '/').split('?')[0];
  if (pathname === '/healthz' && (req.method === 'GET' || req.method === 'HEAD')) return true;
  if (pathname === '/api/external-mcp/mcp') return true;
  return false;
}

/** Connect-style middleware; mount before every other route. */
export function accessGateMiddleware(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  if (!accessGateEnabled() || gateExempt(req) || accessGateAuthorized(req)) {
    next();
    return;
  }
  req.resume();
  res.writeHead(401, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    'WWW-Authenticate': 'Basic realm="OpenChatCut", charset="UTF-8"',
  });
  res.end(JSON.stringify({ error: 'authentication required' }));
}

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
  if (isShuttingDown?.()) {
    res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: false, service: 'openchatcut', shuttingDown: true }));
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ ok: true, service: 'openchatcut' }));
}
