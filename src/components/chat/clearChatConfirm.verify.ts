import assert from 'node:assert/strict';
import { nextClearChatConfirm } from './clearChatConfirm';

assert.deepEqual(
  nextClearChatConfirm(false),
  { armed: true, shouldClear: false },
  'first click arms without clearing',
);
assert.deepEqual(
  nextClearChatConfirm(true),
  { armed: false, shouldClear: true },
  'second click while armed clears and disarms',
);
// After expiry the arm resets to false, so the next click only re-arms.
assert.deepEqual(
  nextClearChatConfirm(false),
  { armed: true, shouldClear: false },
  'click after expiry re-arms instead of clearing',
);

console.log('clearChatConfirm.verify: ok');
