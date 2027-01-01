// Graceful shutdown drain: real HTTP server on a random port — a slow
// in-flight request completes during the drain, new connections are
// refused, an over-long request is force-cut at the timeout, healthz
// flips to 503, and closing a non-running server never hangs.
// npx tsx server/graceful-shutdown.verify.ts
import assert from 'node:assert/strict';
import { Agent, createServer, get, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { healthzMiddleware } from './access-gate.ts';
import {
  closeServerGracefully,
  createShutdownState,
  parseShutdownTimeoutMs,
  type ShutdownState,
} from './graceful-shutdown.ts';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function httpGet(
  port: number,
  path: string,
  agent?: Agent,
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = get({ host: '127.0.0.1', port, path, agent }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
      res.on('error', reject);
      res.on('aborted', () => reject(new Error('response aborted')));
    });
    req.on('error', reject);
  });
}

interface TestServer {
  server: Server;
  port: number;
  state: ShutdownState;
  slowStarted: Promise<void>;
}

async function startTestServer(slowMs: number): Promise<TestServer> {
  const state = createShutdownState();
  let markSlowStarted!: () => void;
  const slowStarted = new Promise<void>((resolve) => { markSlowStarted = resolve; });
  const server = createServer((req, res) => {
    healthzMiddleware(req, res, () => {
      if (req.url === '/slow') {
        markSlowStarted();
        setTimeout(() => {
          if (!res.destroyed) {
            res.writeHead(200, { 'Content-Type': 'text/plain' });
            res.end('slow-done');
          }
        }, slowMs);
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
    }, () => state.shuttingDown);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, port: (server.address() as AddressInfo).port, state, slowStarted };
}

// --- parseShutdownTimeoutMs ---------------------------------------------------
assert.equal(parseShutdownTimeoutMs({}), 25_000, 'unset -> 25s default');
assert.equal(parseShutdownTimeoutMs({ OPENCHATCUT_SHUTDOWN_TIMEOUT_MS: '' }), 25_000);
assert.equal(parseShutdownTimeoutMs({ OPENCHATCUT_SHUTDOWN_TIMEOUT_MS: ' 5000 ' }), 5_000);
assert.equal(parseShutdownTimeoutMs({ OPENCHATCUT_SHUTDOWN_TIMEOUT_MS: '0' }), 0,
  'zero is valid (force immediately)');
assert.equal(parseShutdownTimeoutMs({ OPENCHATCUT_SHUTDOWN_TIMEOUT_MS: '999999' }), 120_000,
  'clamped to 120s max');
assert.equal(parseShutdownTimeoutMs({ OPENCHATCUT_SHUTDOWN_TIMEOUT_MS: '1500.9' }), 1_500,
  'floored');
for (const bad of ['abc', '-5', 'NaN', 'Infinity', '25s']) {
  assert.equal(parseShutdownTimeoutMs({ OPENCHATCUT_SHUTDOWN_TIMEOUT_MS: bad }), 25_000,
    `invalid value ${bad} -> default, never a crash`);
}

// --- shutdown state -------------------------------------------------------------
{
  const state = createShutdownState();
  assert.equal(state.shuttingDown, false);
  assert.equal(state.begin(), true, 'first begin() wins');
  assert.equal(state.shuttingDown, true);
  assert.equal(state.begin(), false, 'second begin() is a no-op');
}

// --- (a) slow request completes during drain; new connections refused ---------
{
  const { server, port, state, slowStarted } = await startTestServer(500);
  assert.equal((await httpGet(port, '/healthz')).status, 200, 'healthz 200 before shutdown');

  const slowResponse = httpGet(port, '/slow');
  await slowStarted; // request is genuinely in flight
  const drain = closeServerGracefully(server, state, 5_000);
  assert.equal(state.shuttingDown, true, 'state flips as soon as the drain begins');

  // A second call during the drain returns the same drain, not a new close.
  assert.equal(closeServerGracefully(server, state, 5_000), drain,
    'concurrent second close returns the same promise');

  await assert.rejects(httpGet(port, '/'), /ECONNREFUSED/,
    'new connections are refused once the drain begins');

  const slow = await slowResponse;
  assert.equal(slow.status, 200, 'in-flight slow request completes during the drain');
  assert.equal(slow.body, 'slow-done');
  assert.deepEqual(await drain, { forced: false }, 'drained cleanly, nothing forced');
  assert.deepEqual(await closeServerGracefully(server, state, 5_000), { forced: false },
    'call after completion returns the same result');
}

// --- (d) healthz during shutdown is 503 -----------------------------------------
{
  const state = createShutdownState();
  state.begin();
  let status = 0;
  let body = '';
  healthzMiddleware(
    { url: '/healthz', method: 'GET', headers: {} } as never,
    {
      writeHead(code: number) { status = code; },
      end(chunk?: string) { body = chunk ?? ''; },
    } as never,
    () => { throw new Error('healthz must not fall through'); },
    () => state.shuttingDown,
  );
  assert.equal(status, 503, 'healthz 503 while shutting down');
  assert.deepEqual(JSON.parse(body), { ok: false, service: 'openchatcut', shuttingDown: true });
}

// --- (b) request slower than the timeout is force-cut ---------------------------
{
  const { server, port, state, slowStarted } = await startTestServer(3_000);
  const slowOutcome = httpGet(port, '/slow').then(
    () => 'completed',
    () => 'cut',
  );
  await slowStarted;
  const startedAt = Date.now();
  const result = await closeServerGracefully(server, state, 200);
  const elapsed = Date.now() - startedAt;
  assert.deepEqual(result, { forced: true }, 'timeout expired -> forced');
  assert.ok(elapsed < 2_000, `forced close returned promptly (${elapsed}ms, slow was 3000ms)`);
  assert.equal(await slowOutcome, 'cut', 'client sees its connection cut');
}

// --- timeout 0 forces immediately ------------------------------------------------
{
  const { server, port, state, slowStarted } = await startTestServer(3_000);
  const slowOutcome = httpGet(port, '/slow').then(() => 'completed', () => 'cut');
  await slowStarted;
  assert.deepEqual(await closeServerGracefully(server, state, 0), { forced: true },
    'timeout 0 forces right after shutdown begins');
  assert.equal(await slowOutcome, 'cut');
}

// --- idle keep-alive connections do not hold the drain open ----------------------
{
  const { server, port, state } = await startTestServer(10);
  const agent = new Agent({ keepAlive: true });
  assert.equal((await httpGet(port, '/', agent)).body, 'ok');
  const startedAt = Date.now();
  const result = await closeServerGracefully(server, state, 5_000);
  assert.deepEqual(result, { forced: false }, 'idle socket closed, not forced');
  assert.ok(Date.now() - startedAt < 2_000, 'drain did not wait out the timeout on an idle socket');
  agent.destroy();
}

// --- (e) closing a server that never ran does not hang ---------------------------
{
  const server = createServer();
  const state = createShutdownState();
  const result = await Promise.race([
    closeServerGracefully(server, state, 5_000),
    sleep(2_000).then(() => { throw new Error('close of non-running server hung'); }),
  ]);
  assert.deepEqual(result, { forced: false },
    'ERR_SERVER_NOT_RUNNING counts as already closed, not forced');
  assert.equal(state.shuttingDown, true);
}

console.log('graceful-shutdown.verify: all checks passed ✓');
