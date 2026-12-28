import assert from 'node:assert/strict';
import { nextResetAllConfirm } from './resetAllConfirm';

assert.deepEqual(
  nextResetAllConfirm(false),
  { armed: true, shouldReset: false },
  'first click arms without resetting any binding',
);
assert.deepEqual(
  nextResetAllConfirm(true),
  { armed: false, shouldReset: true },
  'second click while armed resets and disarms',
);
// After expiry the arm resets to false, so the next click only re-arms.
assert.deepEqual(
  nextResetAllConfirm(false),
  { armed: true, shouldReset: false },
  'click after expiry re-arms instead of resetting',
);

console.log('resetAllConfirm.verify: ok');
