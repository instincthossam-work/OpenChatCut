// Runnable check: `npx tsx server/http-connection-limit.verify.ts`.
// Guards the simultaneous-connection cap (server/http-connection-limit.ts):
// env parsing (invalid/negative/zero/too-small fall back, huge clamps,
// fractional floors, per-server fallback), values actually applied to a
// server instance, and live behaviour with a tiny cap — connections past
// the cap are closed by Node, existing ones survive, and a freed slot
// admits a new connection that gets a real response.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { connect, type Socket } from 'node:net';
import {
  applyHttpConnectionLimit,
  DEFAULT_HTTP_MAX_CONNECTIONS,
  DEFAULT_MOBILE_HTTP_MAX_CONNECTIONS,
  HTTP_MAX_CONNECTIONS_ENV,
  MAX_HTTP_MAX_CONNECTIONS,
  MIN_HTTP_MAX_CONNECTIONS,
  parseHttpMaxConnections,
} from './http-connection-limit.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// --- Defaults: the documented policy, not Node's unbounded default. ---
assert.equal(DEFAULT_HTTP_MAX_CONNECTIONS, 256);
assert.equal(DEFAULT_MOBILE_HTTP_MAX_CONNECTIONS, 32);
assert.equal(MAX_HTTP_MAX_CONNECTIONS, 4_096);
assert.equal(MIN_HTTP_MAX_CONNECTIONS, 8);
assert.equal(parseHttpMaxConnections({}), 256);
assert.equal(
  parseHttpMaxConnections({}, DEFAULT_MOBILE_HTTP_MAX_CONNECTIONS),
  32,
  'mobile-upload fallback applies when env is unset',
);

// --- Invalid / disabling / implausibly small values fall back. ---
for (const bad of ['', '   ', 'abc', '256x', 'NaN', 'Infinity', '-1', '-256', '0', '0.9', '1', '7', '7.9']) {
  assert.equal(
    parseHttpMaxConnections({ [HTTP_MAX_CONNECTIONS_ENV]: bad }),
    256,
    `invalid value ${JSON.stringify(bad)} must fall back to the default (cap cannot be disabled via env)`,
  );
  assert.equal(
    parseHttpMaxConnections({ [HTTP_MAX_CONNECTIONS_ENV]: bad }, DEFAULT_MOBILE_HTTP_MAX_CONNECTIONS),
    32,
    `invalid value ${JSON.stringify(bad)} must fall back to the mobile default`,
  );
}

// --- Valid values are floored, trimmed, and clamped to the ceiling. ---
assert.equal(parseHttpMaxConnections({ [HTTP_MAX_CONNECTIONS_ENV]: '8' }), 8, 'minimum is accepted');
assert.equal(parseHttpMaxConnections({ [HTTP_MAX_CONNECTIONS_ENV]: ' 64.9 ' }), 64, 'fractional floors');
assert.equal(parseHttpMaxConnections({ [HTTP_MAX_CONNECTIONS_ENV]: '512' }), 512);
assert.equal(
  parseHttpMaxConnections({ [HTTP_MAX_CONNECTIONS_ENV]: '512' }, DEFAULT_MOBILE_HTTP_MAX_CONNECTIONS),
  512,
  'a valid env value overrides the per-server fallback for both servers',
);
assert.equal(parseHttpMaxConnections({ [HTTP_MAX_CONNECTIONS_ENV]: '4096' }), 4_096);
assert.equal(parseHttpMaxConnections({ [HTTP_MAX_CONNECTIONS_ENV]: '999999999' }), MAX_HTTP_MAX_CONNECTIONS);

// --- A broken fallback argument cannot unguard the server either. ---
assert.equal(parseHttpMaxConnections({}, Number.NaN), 256);
assert.equal(parseHttpMaxConnections({}, 0), 256);
assert.equal(parseHttpMaxConnections({}, 999_999), MAX_HTTP_MAX_CONNECTIONS);

// --- Applied values land on the server instance verbatim. ---
{
  const probe = createServer();
  assert.equal(probe.maxConnections, undefined, 'Node default is unbounded before the cap is applied');
  assert.equal(applyHttpConnectionLimit(probe, parseHttpMaxConnections({})), 256);
  assert.equal(probe.maxConnections, 256);
  assert.equal(applyHttpConnectionLimit(probe, 32.9), 32, 'explicit value floors');
  assert.equal(probe.maxConnections, 32);
  assert.equal(applyHttpConnectionLimit(probe, 999_999), MAX_HTTP_MAX_CONNECTIONS, 'explicit value clamps');
  assert.equal(probe.maxConnections, MAX_HTTP_MAX_CONNECTIONS);
  // Explicit garbage falls back instead of disabling. Pin the env so the
  // assertion does not depend on the ambient environment.
  const saved = process.env[HTTP_MAX_CONNECTIONS_ENV];
  delete process.env[HTTP_MAX_CONNECTIONS_ENV];
  try {
    assert.equal(applyHttpConnectionLimit(probe, 0), 256, 'explicit 0 must not disable the cap');
    assert.equal(applyHttpConnectionLimit(probe, Number.NaN), 256);
    assert.equal(applyHttpConnectionLimit(probe), 256, 'no-arg applies the env-resolved default');
    assert.equal(probe.maxConnections, 256);
  } finally {
    if (saved === undefined) delete process.env[HTTP_MAX_CONNECTIONS_ENV];
    else process.env[HTTP_MAX_CONNECTIONS_ENV] = saved;
  }
}

async function listen(server: Server): Promise<number> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address === 'object');
  return address.port;
}

function connectionCount(server: Server): Promise<number> {
  return new Promise((resolveCount, rejectCount) => {
    server.getConnections((err, count) => (err ? rejectCount(err) : resolveCount(count)));
  });
}

async function waitForCount(server: Server, expected: number): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    if (await connectionCount(server) === expected) return;
    await sleep(20);
  }
  assert.fail(`server connection count never reached ${expected} (last: ${await connectionCount(server)})`);
}

/** Open a raw socket and hold it with an incomplete request head. */
async function holdConnection(port: number): Promise<Socket> {
  const sock = connect(port, '127.0.0.1');
  sock.on('error', () => { /* close follows */ });
  await once(sock, 'connect');
  sock.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n');
  return sock;
}

/** Complete a held request and return the response head. */
async function finishRequest(sock: Socket): Promise<string> {
  const data = new Promise<string>((resolveData, rejectData) => {
    let buf = '';
    sock.on('data', (chunk) => {
      buf += chunk.toString();
      if (buf.includes('\r\n\r\n')) resolveData(buf);
    });
    sock.on('error', rejectData);
    setTimeout(() => rejectData(new Error('no response within 2s')), 2_000);
  });
  sock.write('Connection: close\r\n\r\n');
  return data;
}

// --- Live: cap of 2 rejects the third connection, frees admit new ones. ---
{
  const server = createServer((_req, res) => res.end('ok'));
  assert.equal(applyHttpConnectionLimit(server, 2), 2, 'explicit small cap honoured for the live test');
  assert.equal(server.maxConnections, 2);
  const port = await listen(server);

  const held1 = await holdConnection(port);
  const held2 = await holdConnection(port);
  await waitForCount(server, 2);

  // Third connection: TCP may connect, but Node must close it without a
  // response while both slots are held.
  const thirdOutcome = await new Promise<string>((resolveOutcome) => {
    const sock = connect(port, '127.0.0.1');
    let got = '';
    sock.on('connect', () => sock.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n'));
    sock.on('data', (chunk) => { got += chunk.toString(); });
    sock.on('error', () => { /* close follows */ });
    sock.on('close', () => resolveOutcome(got ? `data:${got.split('\r\n')[0]}` : 'closed-no-data'));
    setTimeout(() => { sock.destroy(); resolveOutcome('still-open'); }, 2_000);
  });
  assert.equal(thirdOutcome, 'closed-no-data', 'connection past the cap must be closed by the server');
  assert.equal(await connectionCount(server), 2, 'held connections survive the rejection');
  assert.equal(held1.destroyed, false);
  assert.equal(held2.destroyed, false);

  // Free one slot: a new connection is admitted and served for real.
  held1.destroy();
  await waitForCount(server, 1);
  const admitted = await holdConnection(port);
  await waitForCount(server, 2);
  const response = await finishRequest(admitted);
  assert.ok(response.startsWith('HTTP/1.1 200'), `admitted connection must get 200, got: ${response.split('\r\n')[0]}`);
  admitted.destroy();

  // The other originally-held connection still completes normally.
  const heldResponse = await finishRequest(held2);
  assert.ok(heldResponse.startsWith('HTTP/1.1 200'), 'pre-cap connection must not be disturbed');
  held2.destroy();

  server.closeAllConnections?.();
  server.close();
  await once(server, 'close');
}

console.log('http-connection-limit.verify: ok (parsing, applied values, live cap rejects past limit, freed slot admits, held connections survive)');
