// Preview cache cap resolution: defaults match the old inline parse,
// invalid values fall back but are recorded, blank means unset, a
// sub-byte value no longer floors to a 0-byte cap, oversized clamps.
// npx tsx server/preview-cache-limit.verify.ts
import assert from 'node:assert/strict';
import {
  DEFAULT_PREVIEW_CACHE_MAX_BYTES,
  resolvePreviewCacheMaxBytesEnv,
} from './preview-cache-limit.ts';

const unset = resolvePreviewCacheMaxBytesEnv(undefined);
assert.equal(unset.state, 'unset');
assert.equal(unset.effective, DEFAULT_PREVIEW_CACHE_MAX_BYTES);
assert.equal(DEFAULT_PREVIEW_CACHE_MAX_BYTES, 512 * 1024 * 1024);

for (const blank of ['', '   ']) {
  const resolved = resolvePreviewCacheMaxBytesEnv(blank);
  assert.equal(resolved.state, 'unset', 'blank means unset, like the old parse');
  assert.equal(resolved.effective, DEFAULT_PREVIEW_CACHE_MAX_BYTES);
}

// The bug this fixes: a typo silently restored the 512 MiB default.
const typo = resolvePreviewCacheMaxBytesEnv('2GB');
assert.equal(typo.state, 'invalid');
assert.equal(typo.effective, DEFAULT_PREVIEW_CACHE_MAX_BYTES, 'invalid still falls back');

// The other bug: "0.5" used to floor to a 0-byte cap (evict everything).
const subByte = resolvePreviewCacheMaxBytesEnv('0.5');
assert.equal(subByte.state, 'invalid', 'sub-byte value is invalid, not a 0 cap');
assert.equal(subByte.effective, DEFAULT_PREVIEW_CACHE_MAX_BYTES);

for (const bad of ['0', '-5', 'NaN', 'Infinity', '-Infinity']) {
  const resolved = resolvePreviewCacheMaxBytesEnv(bad);
  assert.equal(resolved.state, 'invalid', `${bad} is invalid`);
  assert.equal(resolved.effective, DEFAULT_PREVIEW_CACHE_MAX_BYTES, `${bad} falls back`);
}

const valid = resolvePreviewCacheMaxBytesEnv('1073741824');
assert.equal(valid.state, 'valid');
assert.equal(valid.effective, 1_073_741_824);

const fractional = resolvePreviewCacheMaxBytesEnv('1048576.9');
assert.equal(fractional.state, 'valid');
assert.equal(fractional.effective, 1_048_576, 'fractional values floor, as before');

const tiny = resolvePreviewCacheMaxBytesEnv('1024');
assert.equal(tiny.state, 'valid', 'tiny cap is honoured (preflight warns)');
assert.equal(tiny.effective, 1024);

const clamped = resolvePreviewCacheMaxBytesEnv('1e30');
assert.equal(clamped.state, 'clamped');
assert.equal(clamped.effective, Number.MAX_SAFE_INTEGER);

console.log('preview-cache-limit.verify: all checks passed ✓');
