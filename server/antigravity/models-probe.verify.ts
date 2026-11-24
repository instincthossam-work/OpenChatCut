// Review M4: `agy models` (a network call on the user's Google account) must not
// run on every /status poll or `?refresh=1`. A fake agy CLI counts invocations.
import assert from 'node:assert/strict';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  listAntigravityModels,
  readAntigravityAuth,
  resetAntigravityClientCacheForTest,
  runAgyModelsCommand,
} from './client.ts';
import {
  refreshAgyImageStatus,
  refreshAgyImageStatusThrottled,
  registerAgyImageStatusRefresher,
  resetAgyImageStatusForTest,
} from './image-status.ts';
import { AgyModelsProbe } from './models-probe.ts';
import { AGY_PROBE_CACHE_TTL_MS, AGY_PROBE_MIN_INTERVAL_MS } from './probe-policy.ts';

const dir = await mkdtemp(join(tmpdir(), 'cc-agy-probe-'));
const calls = join(dir, 'calls.log');
const failFlag = join(dir, 'fail.flag');
const windows = process.platform === 'win32';
const cli = join(dir, windows ? 'agy.cmd' : 'agy');

async function writeFakeCli(): Promise<void> {
  if (windows) {
    await writeFile(cli, [
      '@echo off',
      '>>"%~dp0calls.log" echo call',
      'if exist "%~dp0fail.flag" (echo not logged in 1>&2 & exit /b 1)',
      'echo gemini-3-flash-high\tGemini 3 Flash',
      'echo claude-sonnet-4\tClaude Sonnet 4',
      '',
    ].join('\r\n'));
    return;
  }
  await writeFile(cli, [
    '#!/bin/sh',
    `echo call >> "${calls}"`,
    `if [ -f "${failFlag}" ]; then echo 'not logged in' >&2; exit 1; fi`,
    "printf 'gemini-3-flash-high\\tGemini 3 Flash\\n'",
    "printf 'claude-sonnet-4\\tClaude Sonnet 4\\n'",
    '',
  ].join('\n'));
  await chmod(cli, 0o755);
}

async function invocations(): Promise<number> {
  const text = await readFile(calls, 'utf8').catch(() => '');
  return text.split(/\r?\n/).filter((line) => line.trim() === 'call').length;
}

try {
  await writeFakeCli();

  // 1. Production singleton: /status (auth) and /models share one probe.
  resetAntigravityClientCacheForTest();
  const [auth, models, again] = await Promise.all([
    readAntigravityAuth(cli),
    listAntigravityModels(cli),
    readAntigravityAuth(cli),
  ]);
  assert.equal(auth.loggedIn, true);
  assert.equal(again.loggedIn, true);
  assert.deepEqual(models.map((model) => model.id), ['gemini-3-flash-high', 'claude-sonnet-4']);
  assert.equal(await invocations(), 1, 'concurrent /status + /models callers share one `agy models` run');

  for (let poll = 0; poll < 20; poll += 1) await readAntigravityAuth(cli);
  await listAntigravityModels(cli);
  assert.equal(await invocations(), 1, '20 /status polls inside the cache window spawn nothing');

  for (let click = 0; click < 5; click += 1) await readAntigravityAuth(cli, { refresh: true });
  assert.equal(await invocations(), 1, '?refresh=1 right after a probe is rate-limited');

  // 2. The agy image readiness route rides the same cache.
  resetAgyImageStatusForTest();
  registerAgyImageStatusRefresher(async ({ refresh }) => ({
    installed: true, loggedIn: (await readAntigravityAuth(cli, { refresh })).loggedIn, version: '1.4.10',
  }));
  assert.equal((await refreshAgyImageStatus()).loggedIn, true);
  for (let click = 0; click < 10; click += 1) await refreshAgyImageStatusThrottled();
  assert.equal(await invocations(), 1, 'image-routes ?refresh=1 reuses the shared probe');
  resetAgyImageStatusForTest();

  // 3. Clock-driven policy against the real command runner.
  let now = 1_000_000;
  const probe = new AgyModelsProbe(runAgyModelsCommand, { now: () => now });
  const base = await invocations();
  assert.equal((await probe.probe(cli)).ok, true);
  assert.equal(await invocations(), base + 1);
  now += AGY_PROBE_MIN_INTERVAL_MS - 1_000;
  await probe.probe(cli, { refresh: true });
  assert.equal(await invocations(), base + 1, 'refresh within 30 s is served from cache');
  now += 2_000;
  await probe.probe(cli, { refresh: true });
  assert.equal(await invocations(), base + 2, 'refresh after 30 s re-probes once');
  await probe.probe(cli, { refresh: true });
  now += AGY_PROBE_CACHE_TTL_MS - 1_000;
  await probe.probe(cli);
  assert.equal(await invocations(), base + 2, 'plain polls reuse a success for 5 minutes');
  now += 2_000;
  await probe.probe(cli);
  assert.equal(await invocations(), base + 3, 'a stale success is re-probed');

  // 4. Failures (logged out) back off instead of re-running on every poll.
  await writeFile(failFlag, '1');
  now += AGY_PROBE_CACHE_TTL_MS + 1;
  const failed = await probe.probe(cli);
  assert.equal(failed.ok, false);
  assert.match(failed.ok ? '' : failed.error, /not logged in/);
  for (let poll = 0; poll < 10; poll += 1) {
    now += 2_000;
    await probe.probe(cli, { refresh: poll % 2 === 0 });
  }
  assert.equal(await invocations(), base + 4, 'a failed probe is retried at most every 30 s');
  await rm(failFlag);
  now += AGY_PROBE_MIN_INTERVAL_MS;
  assert.equal((await probe.probe(cli)).ok, true, 'a fresh login shows up after the back-off');
  assert.equal(await invocations(), base + 5);

  console.log('models-probe.verify: agy models cache + refresh rate limit passed');
} finally {
  resetAntigravityClientCacheForTest();
  await rm(dir, { recursive: true, force: true });
}
