// Derivative jobs (preview proxies, filmstrips, waveforms) are shared per cache
// key and cancelled when their last client disconnects. A request that arrives
// while a cancelled job is still winding down must get a fresh job, not the
// cancellation (the preview-proxy route turned that into an HTTP 500).
import assert from 'node:assert/strict';
import {
  DerivativeQueue,
  resolveDerivativeConcurrencyEnv,
} from './derivative-queue.ts';

const settle = <T>(promise: Promise<T>) => promise.then(
  (value) => ({ ok: true as const, value }),
  (error: unknown) => ({ ok: false as const, error }),
);

// Shared work: two consumers of the same key run the work once.
{
  const queue = new DerivativeQueue(2);
  let runs = 0;
  const work = async () => { runs += 1; await new Promise((r) => setTimeout(r, 10)); return 'strip'; };
  const a = queue.acquire('k', work);
  const b = queue.acquire('k', work);
  assert.deepEqual(await Promise.all([a.promise, b.promise]), ['strip', 'strip']);
  assert.equal(runs, 1, 'concurrent requests for one key share a single job');
  a.release(); b.release();
}

// Disconnect-then-retry race.
{
  const queue = new DerivativeQueue(2);
  const starts: AbortSignal[] = [];
  let finishCancelled!: () => void;
  const work = (signal: AbortSignal) => {
    starts.push(signal);
    if (starts.length === 1) {
      // The first build notices the abort but takes a moment to exit (ffmpeg kill/close).
      return new Promise<string>((_, reject) => {
        finishCancelled = () => reject(Object.assign(new Error('derivative request cancelled'), { name: 'AbortError' }));
      });
    }
    return Promise.resolve('proxy');
  };
  const first = queue.acquire('proxy:key', work);
  const firstResult = settle(first.promise);
  await new Promise((r) => setImmediate(r));
  first.release(); // the only client disconnected → the running job is aborted
  assert.equal(starts[0]?.aborted, true, 'the abandoned job is aborted');

  const retry = queue.acquire('proxy:key', work); // same media requested again before the old job exits
  const retryResult = settle(retry.promise);
  await new Promise((r) => setImmediate(r));
  finishCancelled();
  const [cancelled, fresh] = await Promise.all([firstResult, retryResult]);
  assert.equal(cancelled.ok, false, 'the abandoned request stays cancelled');
  assert.deepEqual(fresh, { ok: true, value: 'proxy' }, 'the retry must not inherit the cancellation');
  assert.equal(starts.length, 2, 'the retry runs its own job');
  assert.equal(starts[1]?.aborted, false);
  retry.release();
}

// Env resolution (source of truth for the queue + server preflight):
// parseInt semantics, default 2, clamp 1..4 — fallback/clamp are reported,
// never silent, and the effective value matches the old inline parse.
{
  const resolve = (raw: string | undefined) =>
    resolveDerivativeConcurrencyEnv({ OPENCHATCUT_DERIVATIVE_CONCURRENCY: raw });

  const unset = resolve(undefined);
  assert.equal(unset.state, 'unset');
  assert.equal(unset.effective, 2, 'unset falls back to the default 2');
  assert.equal(unset.envName, 'OPENCHATCUT_DERIVATIVE_CONCURRENCY');
  assert.equal(unset.defaultValue, 2);
  assert.equal(unset.minValue, 1);
  assert.equal(unset.maxValue, 4);
  assert.equal(resolve('').state, 'unset', 'empty is unset');
  assert.equal(resolve('  ').state, 'unset', 'whitespace-only is unset');

  const invalid = resolve('abc');
  assert.equal(invalid.state, 'invalid');
  assert.equal(invalid.effective, 2, 'invalid falls back to the default 2');
  assert.equal(invalid.requested, undefined, 'no numeric request for invalid input');

  assert.deepEqual(
    (({ state, effective, requested }) => ({ state, effective, requested }))(resolve('1')),
    { state: 'valid', effective: 1, requested: 1 },
  );
  assert.deepEqual(
    (({ state, effective, requested }) => ({ state, effective, requested }))(resolve('4')),
    { state: 'valid', effective: 4, requested: 4 },
  );
  // parseInt semantics are preserved exactly: trailing junk/fraction ignored.
  assert.deepEqual(
    (({ state, effective, requested }) => ({ state, effective, requested }))(resolve('2.9')),
    { state: 'valid', effective: 2, requested: 2 },
    '"2.9" parses as 2',
  );
  assert.equal(resolve('3abc').effective, 3, '"3abc" parses as 3');

  for (const [raw, effective, requested] of [['0', 1, 0], ['-5', 1, -5], ['99', 4, 99]] as const) {
    const clamped = resolve(raw);
    assert.equal(clamped.state, 'clamped', `"${raw}" is clamped, not silently accepted`);
    assert.equal(clamped.effective, effective, `"${raw}" runs at ${effective}`);
    assert.equal(clamped.requested, requested);
  }
}

console.log('derivative-queue.verify: shared jobs dedupe, a retry after disconnect gets a fresh job, env resolution reports fallback/clamp');
