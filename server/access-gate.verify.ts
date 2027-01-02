// Server access gate: disabled locally, Basic-auth when a password is set,
// healthz + MCP bearer route exempt, wrong credentials rejected.
// npx tsx server/access-gate.verify.ts
import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  accessGateAuthorized,
  accessGateEnabled,
  accessGateMiddleware,
  authClientIp,
  CONTENT_SECURITY_POLICY,
  createAccessGate,
  healthzMiddleware,
  parseAuthThrottleConfig,
  PERMISSIONS_POLICY,
  resolveAccessUserEnv,
  resolveTrustProxyEnv,
  securityHeadersFor,
} from './access-gate.ts';

function req(
  url: string,
  authorization?: string,
  method = 'GET',
  extra: { ip?: string; headers?: Record<string, string> } = {},
): IncomingMessage {
  return {
    url,
    method,
    headers: { ...(authorization ? { authorization } : {}), ...extra.headers },
    socket: { remoteAddress: extra.ip ?? '203.0.113.7' },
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

// Access-user resolver: reports only, never changes runtime behaviour.
// A ':' in the name can never authenticate (Basic splits at the first
// colon) and must NOT silently fall back to the default user.
assert.deepEqual(resolveAccessUserEnv({} as NodeJS.ProcessEnv),
  { state: 'unset', effectiveUser: 'openchatcut' }, 'unset user resolves to the default');
for (const blank of ['', '   ', '\t\n']) {
  assert.deepEqual(
    resolveAccessUserEnv({ OPENCHATCUT_ACCESS_USER: blank } as NodeJS.ProcessEnv),
    { state: 'unset', effectiveUser: 'openchatcut' },
    `blank user ${JSON.stringify(blank)} counts as unset`);
}
assert.deepEqual(
  resolveAccessUserEnv({ OPENCHATCUT_ACCESS_USER: 'hossam' } as NodeJS.ProcessEnv),
  { state: 'valid', effectiveUser: 'hossam' }, 'plain user name is valid');
assert.deepEqual(
  resolveAccessUserEnv({ OPENCHATCUT_ACCESS_USER: '  hossam  ' } as NodeJS.ProcessEnv),
  { state: 'valid', effectiveUser: 'hossam' }, 'configured user is trimmed, as the gate reads it');
assert.deepEqual(
  resolveAccessUserEnv({ OPENCHATCUT_ACCESS_USER: 'a:b' } as NodeJS.ProcessEnv),
  { state: 'invalid', effectiveUser: 'a:b', invalidReason: 'colon' },
  'colon user is invalid and stays effective (no fallback)');
for (const control of ['a\u0007b', 'a\u001fb', 'a\u007fb']) {
  assert.deepEqual(
    resolveAccessUserEnv({ OPENCHATCUT_ACCESS_USER: control } as NodeJS.ProcessEnv),
    { state: 'invalid', effectiveUser: control, invalidReason: 'control-characters' },
    `control character in ${JSON.stringify(control)} is invalid`);
}
// Runtime unchanged for an invalid name: nothing authorizes — not the
// name as typed, not its pre-colon part, not the default user.
{
  const colonEnv = { ...env, OPENCHATCUT_ACCESS_USER: 'a:b' } as NodeJS.ProcessEnv;
  assert.equal(accessGateAuthorized(req('/', basic('a', 'b:correct horse battery')), colonEnv), false,
    'colon user can never log in (split at first colon)');
  assert.equal(accessGateAuthorized(req('/', basic('openchatcut', 'correct horse battery')), colonEnv), false,
    'invalid user does not fall back to the default');
}

// Middleware behaviour with the real process env.
const saved = process.env.OPENCHATCUT_ACCESS_PASSWORD;
process.env.OPENCHATCUT_ACCESS_PASSWORD = 'correct horse battery';
try {
  const run = (r: IncomingMessage) => {
    let status = 0; let nexted = false; const headers: Record<string, string> = {};
    const res = {
      headersSent: false,
      setHeader(name: string, value: string) { headers[name] = value; },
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

// --- brute-force throttling + security headers -------------------------------
// Injectable clock: no real sleeps. Each scenario gets a fresh gate.
{
  const gateEnv = (patch: Record<string, string> = {}) => ({
    OPENCHATCUT_ACCESS_PASSWORD: 'correct horse battery',
    OPENCHATCUT_AUTH_MAX_FAILURES: '3',
    OPENCHATCUT_AUTH_WINDOW_MS: '60000',
    OPENCHATCUT_AUTH_LOCKOUT_MS: '30000',
    ...patch,
  }) as NodeJS.ProcessEnv;
  const wrong = basic('openchatcut', 'wrong');
  const right = basic('openchatcut', 'correct horse battery');

  function harness(env: NodeJS.ProcessEnv, maxTrackedClients?: number) {
    let clock = 1_000_000;
    const logs: string[] = [];
    const gate = createAccessGate({
      env, now: () => clock, maxTrackedClients, log: (m) => logs.push(m),
    });
    const run = (r: IncomingMessage) => {
      let status = 0; let nexted = false; let body = '';
      const headers: Record<string, string> = {};
      const res = {
        headersSent: false,
        setHeader(name: string, value: string) { headers[name] = value; },
        writeHead(code: number, h: Record<string, string>) {
          status = code; Object.assign(headers, h);
        },
        end(chunk?: string) { body = chunk ?? ''; },
      } as unknown as ServerResponse;
      gate.middleware(r, res, () => { nexted = true; });
      return { status, nexted, headers, body };
    };
    return { gate, run, logs, advance: (ms: number) => { clock += ms; } };
  }

  // Below threshold: plain 401s. Threshold attempt: 429 + Retry-After.
  {
    const h = harness(gateEnv());
    assert.equal(h.run(req('/', wrong)).status, 401, 'failure 1 below threshold');
    assert.equal(h.run(req('/', wrong)).status, 401, 'failure 2 below threshold');
    const third = h.run(req('/', wrong));
    assert.equal(third.status, 429, 'threshold failure triggers lockout');
    assert.equal(third.headers['Retry-After'], '30', 'Retry-After is the lockout in seconds');
    assert.equal(third.headers['WWW-Authenticate'], undefined,
      'no Basic challenge on 429 (browser stops re-prompting)');
    assert.match(third.body, /too many/);
    assert.equal(h.logs.length, 1, 'lockout logged once');
    assert.ok(!h.logs[0].includes('wrong'), 'log never carries credentials');

    // During lockout even the correct password (and no credentials) get 429,
    // and attempts do not extend the lockout.
    assert.equal(h.run(req('/', right)).status, 429,
      'correct password refused during lockout (no oracle)');
    assert.equal(h.run(req('/')).status, 429, 'no-credential request also 429 while locked');
    h.advance(20_000);
    const still = h.run(req('/', wrong));
    assert.equal(still.status, 429);
    assert.equal(still.headers['Retry-After'], '10', 'lockout counts down, never extends');
    h.advance(10_001);
    assert.equal(h.run(req('/', right)).nexted, true, 'lockout expires, login works again');
    assert.equal(h.gate.trackedClientCount(), 0, 'expired lockout pruned');
  }

  // Successful login clears the failure count.
  {
    const h = harness(gateEnv());
    h.run(req('/', wrong)); h.run(req('/', wrong));
    assert.equal(h.run(req('/', right)).nexted, true);
    assert.equal(h.gate.trackedClientCount(), 0, 'success clears tracked failures');
    assert.equal(h.run(req('/', wrong)).status, 401, 'count restarted after success');
    assert.equal(h.run(req('/', wrong)).status, 401, 'not locked at 2 fresh failures');
  }

  // No-credential challenges are not counted (browser first hit / prompt).
  {
    const h = harness(gateEnv());
    for (let i = 0; i < 10; i += 1) assert.equal(h.run(req('/')).status, 401);
    assert.equal(h.gate.trackedClientCount(), 0, 'missing header never counted');
    assert.equal(h.run(req('/', right)).nexted, true, 'owner not locked out by prompts');
  }

  // Per-IP isolation + sliding window expiry of old failures.
  {
    const h = harness(gateEnv());
    const attacker = { ip: '198.51.100.9' };
    h.run(req('/', wrong, 'GET', attacker));
    h.run(req('/', wrong, 'GET', attacker));
    assert.equal(h.run(req('/', wrong, 'GET', attacker)).status, 429, 'attacker locked');
    assert.equal(h.run(req('/', right)).nexted, true, 'other IP unaffected');
    assert.equal(h.run(req('/healthz', undefined, 'GET', attacker)).nexted, true,
      'healthz exempt even for a locked IP');
    assert.equal(
      h.run(req('/api/external-mcp/mcp', 'Bearer token', 'POST', attacker)).nexted, true,
      'MCP bearer route exempt even for a locked IP');
  }
  {
    const h = harness(gateEnv());
    h.run(req('/', wrong)); h.run(req('/', wrong));
    h.advance(60_001); // both failures fall out of the window
    assert.equal(h.run(req('/', wrong)).status, 401, 'stale failures expired, no lockout');
    assert.equal(h.gate.trackedClientCount(), 1, 'only the fresh failure tracked');
  }

  // Bounded memory: cap holds, oldest unlocked evicted first.
  {
    const h = harness(gateEnv({ OPENCHATCUT_AUTH_MAX_FAILURES: '100' }), 3);
    for (const ip of ['10.0.0.1', '10.0.0.2', '10.0.0.3', '10.0.0.4', '10.0.0.5']) {
      h.run(req('/', wrong, 'GET', { ip }));
      assert.ok(h.gate.trackedClientCount() <= 3, 'tracked IPs capped');
    }
    assert.equal(h.gate.trackedClientCount(), 3);
    h.advance(60_001);
    h.run(req('/', wrong, 'GET', { ip: '10.0.0.6' }));
    assert.equal(h.gate.trackedClientCount(), 1, 'expired entries pruned on insert');
  }

  // Env parsing: defaults, clamps, invalid -> default (never off, never crash).
  {
    const defaults = parseAuthThrottleConfig({} as NodeJS.ProcessEnv);
    assert.deepEqual(defaults, {
      maxFailures: 10, windowMs: 900_000, lockoutMs: 900_000, trustProxy: false,
    }, 'sane defaults');
    for (const bad of ['abc', '0', '-3', 'NaN', 'Infinity', '']) {
      const parsed = parseAuthThrottleConfig({
        OPENCHATCUT_AUTH_MAX_FAILURES: bad,
        OPENCHATCUT_AUTH_WINDOW_MS: bad,
        OPENCHATCUT_AUTH_LOCKOUT_MS: bad,
      } as NodeJS.ProcessEnv);
      assert.deepEqual(
        [parsed.maxFailures, parsed.windowMs, parsed.lockoutMs],
        [10, 900_000, 900_000], `invalid ${JSON.stringify(bad)} -> defaults`);
    }
    const clamped = parseAuthThrottleConfig({
      OPENCHATCUT_AUTH_MAX_FAILURES: '99999',
      OPENCHATCUT_AUTH_WINDOW_MS: '5',
      OPENCHATCUT_AUTH_LOCKOUT_MS: '99999999999',
    } as NodeJS.ProcessEnv);
    assert.deepEqual(
      [clamped.maxFailures, clamped.windowMs, clamped.lockoutMs],
      [1_000, 1_000, 86_400_000], 'valid values clamped to bounds');
    assert.equal(parseAuthThrottleConfig(
      { OPENCHATCUT_TRUST_PROXY: 'TRUE' } as NodeJS.ProcessEnv).trustProxy, true);
    assert.equal(parseAuthThrottleConfig(
      { OPENCHATCUT_TRUST_PROXY: 'sometimes' } as NodeJS.ProcessEnv).trustProxy, false,
    'only explicit truthy values enable proxy trust');
    // Classifier behind server:check: same enable set, explicit opt-outs
    // recognised, typos flagged invalid instead of passing silently.
    for (const v of ['1', 'true', 'TRUE', ' yes ', 'on']) {
      assert.equal(resolveTrustProxyEnv(
        { OPENCHATCUT_TRUST_PROXY: v } as NodeJS.ProcessEnv).state, 'enabled', v);
    }
    for (const v of ['0', 'false', 'No', 'off']) {
      assert.equal(resolveTrustProxyEnv(
        { OPENCHATCUT_TRUST_PROXY: v } as NodeJS.ProcessEnv).state, 'disabled', v);
      assert.equal(parseAuthThrottleConfig(
        { OPENCHATCUT_TRUST_PROXY: v } as NodeJS.ProcessEnv).trustProxy, false, v);
    }
    for (const v of [undefined, '', '  ']) {
      assert.equal(resolveTrustProxyEnv(
        { OPENCHATCUT_TRUST_PROXY: v } as NodeJS.ProcessEnv).state, 'unset');
    }
    for (const v of ['enabled', 'y', '2', 'sometimes', '-1']) {
      assert.equal(resolveTrustProxyEnv(
        { OPENCHATCUT_TRUST_PROXY: v } as NodeJS.ProcessEnv).state, 'invalid', v);
      assert.equal(parseAuthThrottleConfig(
        { OPENCHATCUT_TRUST_PROXY: v } as NodeJS.ProcessEnv).trustProxy, false,
      `invalid ${v} still behaves as disabled at runtime`);
    }
  }

  // Client IP: X-Forwarded-For honoured only in trust-proxy mode.
  {
    const spoofed = req('/', wrong, 'GET', {
      ip: '172.17.0.1', headers: { 'x-forwarded-for': '198.51.100.9, 172.17.0.1' },
    });
    assert.equal(authClientIp(spoofed, false), '172.17.0.1',
      'XFF ignored without trust mode (spoof-proof)');
    assert.equal(authClientIp(spoofed, true), '198.51.100.9',
      'first XFF entry used in trust mode');
    const garbage = req('/', wrong, 'GET', {
      ip: '172.17.0.1', headers: { 'x-forwarded-for': 'not-an-ip' },
    });
    assert.equal(authClientIp(garbage, true), '172.17.0.1',
      'invalid XFF falls back to socket address');
    assert.equal(authClientIp(req('/', wrong, 'GET', { ip: '::ffff:192.0.2.5' }), false),
      '192.0.2.5', 'IPv4-mapped IPv6 normalized to the same bucket');
  }

  // Security headers on gate responses (401, pass-through, disabled gate).
  {
    const h = harness(gateEnv());
    const challenged = h.run(req('/'));
    assert.equal(challenged.headers['X-Content-Type-Options'], 'nosniff');
    assert.equal(challenged.headers['Referrer-Policy'], 'same-origin');
    assert.equal(challenged.headers['X-Frame-Options'], 'SAMEORIGIN');
    assert.equal(challenged.headers['Strict-Transport-Security'], undefined,
      'no HSTS on plain http');
    const passed = h.run(req('/', right));
    assert.equal(passed.nexted, true);
    assert.equal(passed.headers['X-Content-Type-Options'], 'nosniff',
      'authorized pass-through carries headers downstream');
    const local = harness({} as NodeJS.ProcessEnv);
    const localRun = local.run(req('/'));
    assert.equal(localRun.nexted, true, 'gate disabled locally: pass-through');
    assert.equal(localRun.headers['X-Frame-Options'], 'SAMEORIGIN',
      'headers still set in local mode');
    assert.equal(localRun.headers['Strict-Transport-Security'], undefined,
      'no HSTS locally');
  }

  // HSTS only on demonstrably-https requests.
  {
    const httpsEnv = {
      OPENCHATCUT_EDITOR_URL: 'https://cut.example.com',
    } as NodeJS.ProcessEnv;
    const proxiedHttps = req('/', undefined, 'GET', { headers: { host: 'cut.example.com' } });
    assert.equal(
      securityHeadersFor(proxiedHttps, httpsEnv)['Strict-Transport-Security'],
      'max-age=31536000', 'HSTS when Host matches configured https origin');
    const otherHost = req('/', undefined, 'GET', { headers: { host: 'evil.example' } });
    assert.equal(
      securityHeadersFor(otherHost, httpsEnv)['Strict-Transport-Security'], undefined,
      'no HSTS for a non-matching Host');
    const httpEnv = { OPENCHATCUT_EDITOR_URL: 'http://cut.example.com' } as NodeJS.ProcessEnv;
    assert.equal(
      securityHeadersFor(proxiedHttps, httpEnv)['Strict-Transport-Security'], undefined,
      'no HSTS when configured origin is http');
    const spoofedProto = req('/', undefined, 'GET', {
      headers: { host: 'cut.example.com', 'x-forwarded-proto': 'https' },
    });
    assert.equal(
      securityHeadersFor(spoofedProto, {} as NodeJS.ProcessEnv)['Strict-Transport-Security'],
      undefined, 'X-Forwarded-Proto ignored without trust mode');
    assert.equal(
      securityHeadersFor(spoofedProto, { OPENCHATCUT_TRUST_PROXY: '1' } as NodeJS.ProcessEnv)
        ['Strict-Transport-Security'],
      'max-age=31536000', 'X-Forwarded-Proto honoured in trust mode');
  }

  // Content-Security-Policy: essentials present, dangerous widenings absent,
  // and the header rides challenged / passed / local-mode responses alike.
  {
    const directives = new Map(CONTENT_SECURITY_POLICY.split('; ')
      .map((part) => {
        const [name, ...values] = part.split(' ');
        return [name, values] as const;
      }));
    assert.deepEqual(directives.get('default-src'), ["'self'"]);
    // 'unsafe-eval' is the documented template-host tradeoff; inline
    // scripts must still never run, and WASM compilation must keep working.
    assert.ok(directives.get('script-src')?.includes("'unsafe-eval'"),
      'template-host new Function needs unsafe-eval');
    assert.ok(directives.get('script-src')?.includes("'wasm-unsafe-eval'"),
      'onnxruntime WASM needs wasm-unsafe-eval');
    assert.ok(!directives.get('script-src')?.includes("'unsafe-inline'"),
      'no inline scripts');
    assert.ok(!CONTENT_SECURITY_POLICY.includes('*'), 'no wildcard sources');
    assert.deepEqual(directives.get('connect-src'),
      ["'self'", 'data:', 'blob:', 'https://api.github.com'],
      'only external connect is the upstream release check; no provider APIs');
    assert.ok(directives.get('img-src')?.includes('https:'),
      'stock/template/chat https images');
    assert.ok(directives.get('media-src')?.includes('https:'),
      'stock/template https media');
    assert.ok(directives.get('style-src')?.includes('https://fonts.googleapis.com'),
      'runtime Google Fonts stylesheet');
    assert.ok(directives.get('font-src')?.includes('https://fonts.gstatic.com'),
      'runtime Google Fonts files');
    assert.ok(directives.get('worker-src')?.includes('blob:'),
      'onnxruntime pthread workers may spawn from blob:');
    assert.deepEqual(directives.get('object-src'), ["'none'"]);
    assert.deepEqual(directives.get('base-uri'), ["'self'"]);
    assert.deepEqual(directives.get('form-action'), ["'self'"]);
    assert.deepEqual(directives.get('frame-ancestors'), ["'self'"],
      'frame-ancestors mirrors X-Frame-Options SAMEORIGIN');
    assert.ok(!CONTENT_SECURITY_POLICY.includes('upgrade-insecure-requests'),
      'no upgrade-insecure-requests: plain-http local/LAN use must keep working');

    const h = harness(gateEnv());
    assert.equal(h.run(req('/')).headers['Content-Security-Policy'],
      CONTENT_SECURITY_POLICY, '401 challenge carries CSP');
    assert.equal(h.run(req('/', right)).headers['Content-Security-Policy'],
      CONTENT_SECURITY_POLICY, 'authorized pass-through carries CSP');
    const local = harness({} as NodeJS.ProcessEnv);
    assert.equal(local.run(req('/')).headers['Content-Security-Policy'],
      CONTENT_SECURITY_POLICY, 'local mode still carries CSP');
    assert.equal(
      securityHeadersFor(req('/'), {} as NodeJS.ProcessEnv)['Content-Security-Policy'],
      CONTENT_SECURITY_POLICY, 'securityHeadersFor includes CSP (healthz path)');
  }

  // Cross-origin isolation (COOP same-origin + COEP credentialless):
  // threaded WASM (onnxruntime local ASR) needs crossOriginIsolated in
  // production too, on challenged / passed / local-mode / healthz
  // responses alike — the gate is the one place every response passes.
  {
    const h = harness(gateEnv());
    for (const [label, headers] of [
      ['401 challenge', h.run(req('/')).headers],
      ['authorized pass-through', h.run(req('/', right)).headers],
      ['local mode', harness({} as NodeJS.ProcessEnv).run(req('/')).headers],
      ['healthz path', securityHeadersFor(req('/'), {} as NodeJS.ProcessEnv)],
    ] as const) {
      assert.equal(headers['Cross-Origin-Opener-Policy'], 'same-origin',
        `${label} carries COOP same-origin`);
      assert.equal(headers['Cross-Origin-Embedder-Policy'], 'credentialless',
        `${label} carries COEP credentialless`);
    }
  }

  // Permissions-Policy: audited allowlist. The features the editor
  // actually uses stay available to this origin only; everything else
  // audited is denied, and no feature is delegated cross-origin.
  {
    const features = new Map(PERMISSIONS_POLICY.split(', ')
      .map((part) => {
        const eq = part.indexOf('=');
        return [part.slice(0, eq), part.slice(eq + 1)] as const;
      }));
    for (const feature of ['microphone', 'clipboard-write', 'fullscreen', 'autoplay']) {
      assert.equal(features.get(feature), '(self)',
        `${feature} stays available to this origin (audited use)`);
    }
    for (const feature of [
      'camera', 'display-capture', 'geolocation', 'clipboard-read',
      'payment', 'usb', 'serial', 'hid', 'midi',
      'encrypted-media', 'picture-in-picture', 'screen-wake-lock',
      'accelerometer', 'gyroscope', 'magnetometer',
      'idle-detection', 'local-fonts',
      'publickey-credentials-get', 'identity-credentials-get',
      'xr-spatial-tracking', 'window-management', 'storage-access',
      'browsing-topics', 'interest-cohort',
    ]) {
      assert.equal(features.get(feature), '()',
        `${feature} denied (no audited use in src/)`);
    }
    assert.ok(!PERMISSIONS_POLICY.includes('*'),
      'no wildcard delegation');
    assert.ok(!/https?:/.test(PERMISSIONS_POLICY),
      'no cross-origin delegation');

    const h = harness(gateEnv());
    for (const [label, headers] of [
      ['401 challenge', h.run(req('/')).headers],
      ['authorized pass-through', h.run(req('/', right)).headers],
      ['local mode', harness({} as NodeJS.ProcessEnv).run(req('/')).headers],
      ['healthz path', securityHeadersFor(req('/'), {} as NodeJS.ProcessEnv)],
    ] as const) {
      assert.equal(headers['Permissions-Policy'], PERMISSIONS_POLICY,
        `${label} carries Permissions-Policy`);
    }
  }

  console.log('access gate throttling + security headers: OK');
}
