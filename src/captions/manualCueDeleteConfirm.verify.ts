import assert from 'node:assert/strict';
import { nextManualCueDeleteConfirm } from './manualCueDeleteConfirm';

assert.deepEqual(
  nextManualCueDeleteConfirm(null, 'cue-a'),
  { armedId: 'cue-a', shouldDelete: false },
  'first click arms without deleting',
);
assert.deepEqual(
  nextManualCueDeleteConfirm('cue-a', 'cue-b'),
  { armedId: 'cue-b', shouldDelete: false },
  'arming another cue moves the arm without deleting the first',
);
assert.deepEqual(
  nextManualCueDeleteConfirm('cue-b', 'cue-b'),
  { armedId: null, shouldDelete: true },
  'second click on the armed cue deletes and disarms',
);
// After expiry the arm resets to null, so the next click only re-arms.
assert.deepEqual(
  nextManualCueDeleteConfirm(null, 'cue-b'),
  { armedId: 'cue-b', shouldDelete: false },
  'click after expiry re-arms instead of deleting',
);

console.log('manualCueDeleteConfirm.verify: ok');
