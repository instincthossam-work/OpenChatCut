import assert from 'node:assert/strict';
import { nextResetConfirm } from './resetConfirm';

assert.deepEqual(
  nextResetConfirm(false),
  { armed: true, shouldReset: false },
  'first click arms without resetting',
);
assert.deepEqual(
  nextResetConfirm(true),
  { armed: false, shouldReset: true },
  'second click on the armed button resets and disarms',
);
// After expiry the arm resets to false, so the next click only re-arms.
assert.deepEqual(
  nextResetConfirm(false),
  { armed: true, shouldReset: false },
  'click after expiry re-arms instead of resetting',
);

console.log('resetConfirm.verify: ok');
