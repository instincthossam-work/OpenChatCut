import assert from 'node:assert/strict';
import { nextLogoutConfirm } from './logoutConfirm';

assert.deepEqual(
  nextLogoutConfirm(false),
  { armed: true, shouldLogout: false },
  'first click arms without signing out',
);
assert.deepEqual(
  nextLogoutConfirm(true),
  { armed: false, shouldLogout: true },
  'second click on the armed button signs out and disarms',
);
// After expiry the arm resets to false, so the next click only re-arms.
assert.deepEqual(
  nextLogoutConfirm(false),
  { armed: true, shouldLogout: false },
  'click after expiry re-arms instead of signing out',
);

console.log('logoutConfirm.verify: ok');
