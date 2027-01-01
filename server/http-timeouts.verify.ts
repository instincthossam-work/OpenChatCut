// Runnable check: `npx tsx server/http-timeouts.verify.ts`.
// Guards the explicit HTTP timeouts (server/http-timeouts.ts): env parsing
// (invalid/negative/huge/empty fall back or clamp, guards cannot be
// disabled by a typo), values actually applied to a server instance, and
// live behaviour with short values — slowloris headers are cut, a slow
// body and a delayed streaming response survive with requestTimeout
// disabled, a finite request timeout really enforces, and keep-alive
// connections are reused.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Agent, createServer, request, type Server } from 'node:http';
import { connect } from 'node:net';
import {
  applyHttpTimeouts,
  DEFAULT_HTTP_HEADERS_TIMEOUT_MS,
  DEFAULT_HTTP_KEEP_ALIVE_TIMEOUT_MS,
  DEFAULT_HTTP_REQUEST_TIMEOUT_MS,
  HTTP_HEADERS_TIMEOUT_ENV,
  HTTP_KEEP_ALIVE_TIMEOUT_ENV,
  HTTP_REQUEST_TIMEOUT_ENV,
  MAX_HTTP_HEADERS_TIMEOUT_MS,
  MAX_HTTP_KEEP_ALIVE_TIMEOUT_MS,
  MAX_HTTP_REQUEST_TIMEOUT_MS,
  parseHttpTimeouts,
} from './http-timeouts.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// --- Defaults: the documented policy, not Node's 60s/300s/5s. ---
assert.equal(DEFAULT_HTTP_HEADERS_TIMEOUT_MS, 10_000);
assert.equal(DEFAULT_HTTP_KEEP_ALIVE_TIMEOUT_MS, 100_000);
assert.equal(DEFAULT_HTTP_REQUEST_TIMEOUT_MS, 0, 'request timeout disabled by default');
assert.deepEqual(parseHttpTimeouts({}), {
  headersTimeoutMs: 10_000,
  keepAliveTimeoutMs: 100_000,
  requestTimeoutMs: 0,
  connectionsCheckingIntervalMs: 5_000,
});

// --- Invalid values fall back to the default for every field. ---
for (const bad of ['', '   ', 'abc', '10s', 'NaN', 'Infinity', '-5', '-100000']) {
  const parsed = parseHttpTimeouts({
    [HTTP_HEADERS_TIMEOUT_ENV]: bad,
    [HTTP_KEEP_ALIVE_TIMEOUT_ENV]: bad,
    [HTTP_REQUEST_TIMEOUT_ENV]: bad,
  });
  assert.deepEqual(
    parsed,
    { headersTimeoutMs: 10_000, keepAliveTimeoutMs: 100_000, requestTimeoutMs: 0, connectionsCheckingIntervalMs: 5_000 },
    `invalid value ${JSON.stringify(bad)} must fall back to defaults`,
  );
}

// --- Guards cannot be disabled or made implausibly small via env. ---
for (const small of ['0', '1', '999', '999.9']) {
  const parsed = parseHttpTimeouts({
    [HTTP_HEADERS_TIMEOUT_ENV]: small,
    [HTTP_KEEP_ALIVE_TIMEOUT_ENV]: small,
  });
  assert.equal(parsed.headersTimeoutMs, 10_000, `headers ${small} must fall back`);
  assert.equal(parsed.keepAliveTimeoutMs, 100_000, `keep-alive ${small} must fall back`);
}
// …but requestTimeout 0 is the explicit "disabled" setting, and a
// sub-second positive value is a typo that falls back to disabled.
assert.equal(parseHttpTimeouts({ [HTTP_REQUEST_TIMEOUT_ENV]: '0' }).requestTimeoutMs, 0);
assert.equal(parseHttpTimeouts({ [HTTP_REQUEST_TIMEOUT_ENV]: '500' }).requestTimeoutMs, 0);

// --- Valid values are floored and clamped to the ceilings. ---
assert.deepEqual(
  parseHttpTimeouts({
    [HTTP_HEADERS_TIMEOUT_ENV]: ' 15000.9 ',
    [HTTP_KEEP_ALIVE_TIMEOUT_ENV]: '65000',
    [HTTP_REQUEST_TIMEOUT_ENV]: '3600000',
  }),
  { headersTimeoutMs: 15_000, keepAliveTimeoutMs: 65_000, requestTimeoutMs: 3_600_000, connectionsCheckingIntervalMs: 5_000 },
);
assert.deepEqual(
  parseHttpTimeouts({
    [HTTP_HEADERS_TIMEOUT_ENV]: '999999999',
    [HTTP_KEEP_ALIVE_TIMEOUT_ENV]: '999999999',
    [HTTP_REQUEST_TIMEOUT_ENV]: '999999999999',
  }),
  {
    headersTimeoutMs: MAX_HTTP_HEADERS_TIMEOUT_MS,
    keepAliveTimeoutMs: MAX_HTTP_KEEP_ALIVE_TIMEOUT_MS,
    requestTimeoutMs: MAX_HTTP_REQUEST_TIMEOUT_MS,
    connectionsCheckingIntervalMs: 5_000,
  },
);

// --- A finite request window clamps the headers window into it. ---
assert.equal(
  parseHttpTimeouts({
    [HTTP_HEADERS_TIMEOUT_ENV]: '60000',
    [HTTP_REQUEST_TIMEOUT_ENV]: '5000',
  }).headersTimeoutMs,
  5_000,
);
assert.equal(
  parseHttpTimeouts({ [HTTP_REQUEST_TIMEOUT_ENV]: '5000' }).headersTimeoutMs,
  5_000,
  'default headers timeout also clamps into a short request window',
);

// --- Applied values land on the server instance verbatim. ---
const probe = createServer();
const applied = applyHttpTimeouts(probe, parseHttpTimeouts({}));
assert.deepEqual(applied, { headersTimeoutMs: 10_000, keepAliveTimeoutMs: 100_000, requestTimeoutMs: 0, connectionsCheckingIntervalMs: 5_000 });
assert.equal(probe.headersTimeout, 10_000);
assert.equal(probe.keepAliveTimeout, 100_000);
assert.equal(probe.requestTimeout, 0);
assert.equal(probe.timeout, 0, 'socket inactivity timeout explicitly disabled (SSE/uploads)');
assert.equal(
  (probe as unknown as { connectionsCheckingInterval: number }).connectionsCheckingInterval,
  5_000,
  'enforcement scan interval (Node default 30s would delay the headers cut)',
);

async function listen(server: Server): Promise<number> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  return address.port;
}

async function close(server: Server): Promise<void> {
  server.closeAllConnections?.();
  server.close();
  await once(server, 'close');
}

// --- Live: slowloris headers are cut at headersTimeout. ---
{
  const server = createServer((_req, res) => res.end('ok'));
  applyHttpTimeouts(server, { headersTimeoutMs: 300, keepAliveTimeoutMs: 5_000, requestTimeoutMs: 0, connectionsCheckingIntervalMs: 100 });
  const port = await listen(server);
  const started = Date.now();
  const closedAfterMs = await new Promise<number>((resolveProbe, rejectProbe) => {
    const sock = connect(port, '127.0.0.1', () => {
      sock.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n');
    });
    const drip = setInterval(() => {
      if (!sock.destroyed) sock.write('X-Drip: x\r\n');
    }, 100);
    sock.on('data', () => { /* a 408 head may arrive before close */ });
    sock.on('error', () => { /* close follows */ });
    sock.on('close', () => {
      clearInterval(drip);
      resolveProbe(Date.now() - started);
    });
    setTimeout(() => {
      clearInterval(drip);
      sock.destroy();
      rejectProbe(new Error('slowloris connection was not closed within 3s'));
    }, 3_000);
  });
  assert.ok(closedAfterMs >= 250, `headers cut too early (${closedAfterMs}ms)`);
  assert.ok(closedAfterMs < 2_000, `headers cut too late (${closedAfterMs}ms)`);
  await close(server);
}

// --- Live: slow body + delayed streaming response survive requestTimeout 0,
//     and keep-alive reuses one connection. ---
{
  let connections = 0;
  const server = createServer((req, res) => {
    if (req.url === '/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('data: first\n\n');
      setTimeout(() => res.end('data: second\n\n'), 800);
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(Buffer.from(c)));
    req.on('end', () => res.end(Buffer.concat(chunks)));
  });
  server.on('connection', () => { connections += 1; });
  applyHttpTimeouts(server, { headersTimeoutMs: 5_000, keepAliveTimeoutMs: 5_000, requestTimeoutMs: 0, connectionsCheckingIntervalMs: 100 });
  const port = await listen(server);
  const agent = new Agent({ keepAlive: true });

  const echo = await new Promise<string>((resolveProbe, rejectProbe) => {
    const req = request({ host: '127.0.0.1', port, path: '/echo', method: 'POST', agent }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(Buffer.from(c)));
      res.on('end', () => resolveProbe(Buffer.concat(chunks).toString()));
    });
    req.on('error', rejectProbe);
    req.write('slow-');
    setTimeout(() => req.write('body-'), 400);
    setTimeout(() => req.end('drip'), 800);
  });
  assert.equal(echo, 'slow-body-drip', 'slow upload body must not be cut');

  const streamed = await new Promise<string>((resolveProbe, rejectProbe) => {
    const req = request({ host: '127.0.0.1', port, path: '/stream', agent }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(Buffer.from(c)));
      res.on('end', () => resolveProbe(Buffer.concat(chunks).toString()));
    });
    req.on('error', rejectProbe);
    req.end();
  });
  assert.equal(streamed, 'data: first\n\ndata: second\n\n', 'delayed SSE-style response must complete');
  assert.equal(connections, 1, 'keep-alive must reuse the same connection');
  agent.destroy();
  await close(server);
}

// --- Live: a finite request timeout really enforces (env ceiling works). ---
{
  const server = createServer((req, res) => {
    req.on('data', () => { /* drain */ });
    req.on('end', () => res.end('too late'));
  });
  // headersTimeout <= requestTimeout, as parseHttpTimeouts guarantees.
  applyHttpTimeouts(server, { headersTimeoutMs: 300, keepAliveTimeoutMs: 5_000, requestTimeoutMs: 400, connectionsCheckingIntervalMs: 100 });
  const port = await listen(server);
  const outcome = await new Promise<string>((resolveProbe) => {
    const req = request({ host: '127.0.0.1', port, path: '/', method: 'POST' }, (res) => {
      res.resume();
      res.on('end', () => resolveProbe(`status-${res.statusCode}`));
    });
    req.on('error', () => resolveProbe('client-error'));
    req.write('partial');
    setTimeout(() => { if (!req.destroyed) req.end('rest'); }, 1_200);
    setTimeout(() => resolveProbe('no-outcome'), 3_000);
  });
  assert.notEqual(outcome, 'status-200', 'finite request timeout must cut a slow body');
  assert.notEqual(outcome, 'no-outcome', 'finite request timeout must act within 3s');
  await sleep(50);
  await close(server);
}

console.log('http-timeouts.verify: ok (parsing, applied values, slowloris cut, slow body/SSE survive, finite ceiling enforces, keep-alive reuse)');
