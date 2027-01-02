// MEDIA_DIR resolution: blank means unset (keystore trims), absolute
// paths are honoured, ~/ expands against the given home, and a relative
// path is recorded invalid instead of silently falling back — the bug
// the preflight media-dir check now surfaces.
// npx tsx server/media-dir-env.verify.ts
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { resolveMediaDirEnv } from './media-dir-env.ts';

const home = join(resolve('/'), 'home', 'tester');

const unset = resolveMediaDirEnv(undefined, home);
assert.equal(unset.state, 'unset');
assert.equal(unset.effective, null);
assert.equal(unset.envName, 'MEDIA_DIR');

for (const blank of ['', '   ']) {
  const resolved = resolveMediaDirEnv(blank, home);
  assert.equal(resolved.state, 'unset', 'blank means unset, keystore trims');
  assert.equal(resolved.effective, null);
}

const absolute = resolveMediaDirEnv(join(resolve('/'), 'data', 'assets'), home);
assert.equal(absolute.state, 'valid');
assert.equal(absolute.effective, join(resolve('/'), 'data', 'assets'));

// Surrounding spaces are trimmed by the keystore before the runtime
// sees the value, so they must not turn a good path invalid here.
const padded = resolveMediaDirEnv(`  ${join(resolve('/'), 'data', 'assets')}  `, home);
assert.equal(padded.state, 'valid');
assert.equal(padded.effective, join(resolve('/'), 'data', 'assets'));

const tilde = resolveMediaDirEnv('~/assets', home);
assert.equal(tilde.state, 'valid');
assert.equal(tilde.effective, join(home, 'assets'), '~/ expands against home');

const bareTilde = resolveMediaDirEnv('~', home);
assert.equal(bareTilde.state, 'valid');
assert.equal(bareTilde.effective, home);

// The bug this surfaces: a relative path used to fall back to the
// profile default with no signal anywhere.
for (const relative of ['media/uploads', './assets', '../assets', '~other/assets']) {
  const resolved = resolveMediaDirEnv(relative, home);
  assert.equal(resolved.state, 'invalid', `${relative} is invalid, not honoured`);
  assert.equal(resolved.effective, null, 'invalid falls back to the default');
  assert.equal(resolved.requested, relative, 'requested value is recorded');
}

console.log('media-dir-env.verify: all checks passed ✓');
