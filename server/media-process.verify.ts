import assert from 'node:assert/strict';
import {
  ffmpegThreadArgs,
  ffmpegThreadCount,
  resolveFfmpegThreadsEnv,
} from './media-process.ts';

const previous = process.env.OPENCHATCUT_FFMPEG_THREADS;
try {
  delete process.env.OPENCHATCUT_FFMPEG_THREADS;
  assert.equal(ffmpegThreadCount(8), 6);
  assert.deepEqual(ffmpegThreadArgs(4), ['-threads', '3']);
  process.env.OPENCHATCUT_FFMPEG_THREADS = '2';
  assert.equal(ffmpegThreadCount(16), 2);
  process.env.OPENCHATCUT_FFMPEG_THREADS = '99';
  assert.equal(ffmpegThreadCount(4), 4, 'override must not exceed available cores');
} finally {
  if (previous === undefined) delete process.env.OPENCHATCUT_FFMPEG_THREADS;
  else process.env.OPENCHATCUT_FFMPEG_THREADS = previous;
}

// Env resolution (source of truth for ffmpegThreadCount + server
// preflight): default ceil(75% of cores), valid override floored and
// capped at the core count, invalid falls back — reported, never silent.
{
  const resolve = (cores: number, raw: string | undefined) =>
    resolveFfmpegThreadsEnv(cores, { OPENCHATCUT_FFMPEG_THREADS: raw });

  const unset = resolve(8, undefined);
  assert.equal(unset.state, 'unset');
  assert.equal(unset.effective, 6, 'unset defaults to ceil(75% of 8)');
  assert.equal(unset.defaultValue, 6);
  assert.equal(unset.cores, 8, 'resolution reports the core count used');
  assert.equal(unset.envName, 'OPENCHATCUT_FFMPEG_THREADS');
  assert.equal(resolve(8, '').state, 'unset', 'empty is unset');
  assert.equal(resolve(8, '  ').state, 'unset', 'whitespace-only is unset');
  assert.equal(resolve(1, undefined).effective, 1, 'single core still gets 1 thread');
  assert.equal(resolve(2, undefined).effective, 2, 'ceil(75% of 2) = 2');

  for (const bad of ['abc', '0', '-3', '0.5', 'Infinity', 'NaN']) {
    const invalid = resolve(8, bad);
    assert.equal(invalid.state, 'invalid', `"${bad}" is invalid, distinct from unset`);
    assert.equal(invalid.effective, 6, `"${bad}" falls back to the default`);
    assert.equal(invalid.requested, undefined, 'no numeric request for invalid input');
  }

  assert.deepEqual(
    (({ state, effective, requested }) => ({ state, effective, requested }))(resolve(8, '2')),
    { state: 'valid', effective: 2, requested: 2 },
  );
  assert.deepEqual(
    (({ state, effective, requested }) => ({ state, effective, requested }))(resolve(8, '8')),
    { state: 'valid', effective: 8, requested: 8 },
    'override equal to the core count is valid, not clamped',
  );
  assert.equal(resolve(8, '2.9').effective, 2, 'valid override is floored');

  const clamped = resolve(4, '99');
  assert.equal(clamped.state, 'clamped', 'override above the core count is clamped, not silent');
  assert.equal(clamped.effective, 4);
  assert.equal(clamped.requested, 99);
  assert.equal(resolve(8, '9').state, 'clamped');
  assert.equal(resolve(8, '9').effective, 8);
}

console.log('media process thread limit verification passed');
