import assert from 'node:assert/strict';
import { nextLocalModelDeleteConfirm } from './localModelDeleteConfirm';

assert.deepEqual(
  nextLocalModelDeleteConfirm(null, 'whisper-small'),
  { armedId: 'whisper-small', shouldDelete: false },
  'first click arms without deleting',
);
assert.deepEqual(
  nextLocalModelDeleteConfirm('whisper-small', 'whisper-large'),
  { armedId: 'whisper-large', shouldDelete: false },
  'arming another model moves the arm without deleting the first',
);
assert.deepEqual(
  nextLocalModelDeleteConfirm('whisper-large', 'whisper-large'),
  { armedId: null, shouldDelete: true },
  'second click on the armed model deletes and disarms',
);
// After expiry the arm resets to null, so the next click only re-arms.
assert.deepEqual(
  nextLocalModelDeleteConfirm(null, 'whisper-large'),
  { armedId: 'whisper-large', shouldDelete: false },
  'click after expiry re-arms instead of deleting',
);

console.log('localModelDeleteConfirm.verify: ok');
