// Multipart upload limit resolution: defaults match the old inline
// envLimit parse exactly, invalid values fall back but are recorded,
// blank means unset, oversized values clamp visibly.
// npx tsx server/multipart-limits.verify.ts
import assert from 'node:assert/strict';
import {
  defaultMultipartMaxBytes,
  resolveMultipartLimitsEnv,
} from './multipart-limits.ts';

const perFile = 2 * 1024 ** 3;

const unset = resolveMultipartLimitsEnv({}, perFile);
assert.equal(unset.anyConfigured, false);
assert.deepEqual(unset.limits, {
  idleTtlMs: 2 * 60 * 60_000,
  absoluteTtlMs: 24 * 60 * 60_000,
  activeGraceMs: 2 * 60_000,
  maxSessions: 32,
  maxBytes: 2 * perFile,
});
assert.ok(unset.knobs.every((knob) => knob.state === 'unset'));

const blank = resolveMultipartLimitsEnv(
  { UPLOAD_MULTIPART_MAX_BYTES: '   ', UPLOAD_MULTIPART_MAX_SESSIONS: '' },
  perFile,
);
assert.equal(blank.anyConfigured, false, 'blank means unset, like the old parse');
assert.equal(blank.limits.maxBytes, 2 * perFile);

// The bug this fixes: a typo silently restored the 2x total cap.
const typo = resolveMultipartLimitsEnv({ UPLOAD_MULTIPART_MAX_BYTES: '4GB' }, perFile);
assert.equal(typo.anyConfigured, true);
assert.equal(typo.limits.maxBytes, 2 * perFile, 'invalid still falls back');
assert.equal(
  typo.knobs.find((knob) => knob.envName === 'UPLOAD_MULTIPART_MAX_BYTES')?.state,
  'invalid',
);

for (const bad of ['0', '-5', 'NaN', 'Infinity']) {
  const resolved = resolveMultipartLimitsEnv({ UPLOAD_MULTIPART_MAX_SESSIONS: bad }, perFile);
  assert.equal(resolved.limits.maxSessions, 32, `${bad} falls back`);
  assert.equal(
    resolved.knobs.find((knob) => knob.envName === 'UPLOAD_MULTIPART_MAX_SESSIONS')?.state,
    'invalid',
  );
}

const valid = resolveMultipartLimitsEnv(
  {
    UPLOAD_MULTIPART_IDLE_TTL_MS: '3600000',
    UPLOAD_MULTIPART_MAX_SESSIONS: '8.9',
    UPLOAD_MULTIPART_MAX_BYTES: '1073741824',
  },
  perFile,
);
assert.equal(valid.limits.idleTtlMs, 3_600_000);
assert.equal(valid.limits.maxSessions, 8, 'fractional values floor, as before');
assert.equal(valid.limits.maxBytes, 1_073_741_824);
assert.ok(valid.knobs
  .filter((knob) => knob.state !== 'unset')
  .every((knob) => knob.state === 'valid'));

const clamped = resolveMultipartLimitsEnv(
  { UPLOAD_MULTIPART_MAX_BYTES: '1e30' },
  perFile,
);
assert.equal(clamped.limits.maxBytes, Number.MAX_SAFE_INTEGER);
assert.equal(
  clamped.knobs.find((knob) => knob.envName === 'UPLOAD_MULTIPART_MAX_BYTES')?.state,
  'clamped',
);

assert.equal(defaultMultipartMaxBytes(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER,
  'default total saturates instead of overflowing');

console.log('multipart-limits.verify: all checks passed ✓');
