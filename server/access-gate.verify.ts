// Server access gate: disabled locally, Basic-auth when a password is set,
// healthz + MCP bearer route exempt, wrong credentials rejected.
// npx tsx server/access-gate.verify.ts
import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  accessGateAuthorized,
  accessGateEnabled,
  accessGateMiddleware,
  healthzMiddleware,
} from './access-gate.ts';

function req(url: string, authorization?: string, method = 'GET'): IncomingMessage {
  return {
    url,
    method,
    headers: authorization ? { authorization } : {},
    resume() {},
  } as unknown as IncomingMessage;
}
const basic = (user: string, pass: string) =>
  `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;

const env = { OPENCHATCUT_ACCESS_PASSWORD: 'correct horse battery' } as NodeJS.ProcessEnv;

// Disabled without a password: local trust model unchanged, nothing authorized by the gate.
assert.equal(accessGateEnabled({} as NodeJS.ProcessEnv), false);
assert.equal(accessGateAuthorized(req('/', basic('openchatcut', 'x')), {} as NodeJS.ProcessEnv), false);

// Enabled: exact user+password only.
assert.equal(accessGateEnabled(env), true);
assert.equal(accessGateAuthorized(req('/', basic('openchatcut', 'correct horse battery')), env), true);
assert.equal(accessGateAuthorized(req('/', basic('openchatcut', 'wrong')), env), false,
  'wrong password rejected');
assert.equal(accessGateAuthorized(req('/', basic('admin', 'correct horse battery')), env), false,
  'wrong user rejected');
assert.equal(accessGateAuthorized(req('/'), env), false, 'missing header rejected');
assert.equal(accessGateAuthorized(req('/', 'Bearer abc'), env), false, 'bearer is not basic');
assert.equal(accessGateAuthorized(
  req('/', basic('hossam', 'correct horse battery')),
  { ...env, OPENCHATCUT_ACCESS_USER: 'hossam' } as NodeJS.ProcessEnv,
), true, 'custom user honoured');
// Passwords may contain colons.
assert.equal(accessGateAuthorized(
  req('/', basic('openchatcut', 'a:b:c')),
  { OPENCHATCUT_ACCESS_PASSWORD: 'a:b:c' } as NodeJS.ProcessEnv,
), true);

// Middleware behaviour with the real process env.
const saved = process.env.OPENCHATCUT_ACCESS_PASSWORD;
process.env.OPENCHATCUT_ACCESS_PASSWORD = 'correct horse battery';
try {
  const run = (r: IncomingMessage) => {
    let status = 0; let nexted = false; const headers: Record<string, string> = {};
    const res = {
      writeHead(code: number, h: Record<string, string>) { status = code; Object.assign(headers, h); },
      end() {},
    } as unknown as ServerResponse;
    accessGateMiddleware(r, res, () => { nexted = true; });
    return { status, nexted, headers };
  };
  assert.equal(run(req('/')).status, 401, 'unauthenticated page request challenged');
  assert.match(run(req('/')).headers['WWW-Authenticate'] ?? '', /Basic/);
  assert.equal(run(req('/', basic('openchatcut', 'correct horse battery'))).nexted, true);
  assert.equal(run(req('/healthz')).nexted, true, 'healthz exempt');
  assert.equal(run(req('/api/external-mcp/mcp', 'Bearer token', 'POST')).nexted, true,
    'MCP route keeps its own bearer auth');
  assert.equal(run(req('/api/accounts')).status, 401, 'API gated too');

  let healthStatus = 0;
  healthzMiddleware(req('/healthz'), {
    writeHead(code: number) { healthStatus = code; }, end() {},
  } as unknown as ServerResponse, () => { throw new Error('healthz must not fall through'); });
  assert.equal(healthStatus, 200);

  // Graceful shutdown: healthz flips to 503 so the proxy stops routing
  // new work here while in-flight requests drain. Without the callback
  // (or with it false) the original 200 behaviour is unchanged.
  const runHealthz = (isShuttingDown?: () => boolean) => {
    let status = 0; let body = '';
    healthzMiddleware(req('/healthz'), {
      writeHead(code: number) { status = code; },
      end(chunk?: string) { body = chunk ?? ''; },
    } as unknown as ServerResponse,
    () => { throw new Error('healthz must not fall through'); }, isShuttingDown);
    return { status, body: JSON.parse(body) as Record<string, unknown> };
  };
  assert.deepEqual(runHealthz(), { status: 200, body: { ok: true, service: 'openchatcut' } },
    'no shutdown callback: 200 as before');
  assert.equal(runHealthz(() => false).status, 200, 'not shutting down: 200');
  assert.deepEqual(runHealthz(() => true), {
    status: 503,
    body: { ok: false, service: 'openchatcut', shuttingDown: true },
  }, 'shutting down: 503 with shuttingDown flag');
} finally {
  if (saved === undefined) delete process.env.OPENCHATCUT_ACCESS_PASSWORD;
  else process.env.OPENCHATCUT_ACCESS_PASSWORD = saved;
}
console.log('access gate: OK');

// Behind a reverse proxy the socket is NOT loopback: gate credentials +
// configured public origin must authorize, everything else must not.
{
  const { trustedEditorRequest } = await import('./editor-auth.ts');
  const { projectStoreHttpAuthorized, projectStoreReadAuthorized } =
    await import('./project-store-http-auth.ts');
  const savedPass = process.env.OPENCHATCUT_ACCESS_PASSWORD;
  const savedUrl = process.env.OPENCHATCUT_EDITOR_URL;
  process.env.OPENCHATCUT_ACCESS_PASSWORD = 'correct horse battery';
  process.env.OPENCHATCUT_EDITOR_URL = 'https://cut.example.com';
  try {
    const proxied = (authorization?: string, origin = 'https://cut.example.com') => ({
      method: 'POST',
      headers: {
        host: 'cut.example.com', origin, 'sec-fetch-site': 'same-origin',
        ...(authorization ? { authorization } : {}),
      },
      socket: { remoteAddress: '172.17.0.1' },
    }) as unknown as IncomingMessage;
    const good = basic('openchatcut', 'correct horse battery');
    assert.equal(trustedEditorRequest(proxied(good), true), true,
      'proxied + gate credentials + matching origin is trusted');
    assert.equal(trustedEditorRequest(proxied(), true), false,
      'proxied without credentials rejected');
    assert.equal(trustedEditorRequest(proxied(basic('openchatcut', 'wrong')), true), false,
      'proxied with wrong password rejected');
    assert.equal(trustedEditorRequest(proxied(good, 'https://evil.example'), true), false,
      'cross-origin rejected even with credentials');
    assert.equal(projectStoreHttpAuthorized(proxied(good)), true,
      'project-store write authorized behind proxy with gate');
    assert.equal(projectStoreHttpAuthorized(proxied()), false);
    assert.equal(projectStoreReadAuthorized(proxied(good)), true);
  } finally {
    if (savedPass === undefined) delete process.env.OPENCHATCUT_ACCESS_PASSWORD;
    else process.env.OPENCHATCUT_ACCESS_PASSWORD = savedPass;
    if (savedUrl === undefined) delete process.env.OPENCHATCUT_EDITOR_URL;
    else process.env.OPENCHATCUT_EDITOR_URL = savedUrl;
  }
  console.log('access gate proxied trust: OK');
}
