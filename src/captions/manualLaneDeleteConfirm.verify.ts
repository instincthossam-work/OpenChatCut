import assert from 'node:assert/strict';
import { nextManualLaneDeleteConfirm } from './manualLaneDeleteConfirm';

assert.deepEqual(
  nextManualLaneDeleteConfirm(null, 'lane-a'),
  { armedId: 'lane-a', shouldDelete: false },
  'first click arms without deleting',
);
assert.deepEqual(
  nextManualLaneDeleteConfirm('lane-a', 'lane-b'),
  { armedId: 'lane-b', shouldDelete: false },
  'arming another lane moves the arm without deleting the first',
);
assert.deepEqual(
  nextManualLaneDeleteConfirm('lane-b', 'lane-b'),
  { armedId: null, shouldDelete: true },
  'second click on the armed lane deletes and disarms',
);
// After expiry the arm resets to null, so the next click only re-arms.
assert.deepEqual(
  nextManualLaneDeleteConfirm(null, 'lane-b'),
  { armedId: 'lane-b', shouldDelete: false },
  'click after expiry re-arms instead of deleting',
);

console.log('manualLaneDeleteConfirm.verify: ok');
