import assert from 'node:assert/strict';
import { nextTimelineDeleteConfirm } from './timelineDeleteConfirm';

assert.deepEqual(
  nextTimelineDeleteConfirm(null, 'tl-a'),
  { armedId: 'tl-a', shouldDelete: false },
  'first click arms without deleting the sequence',
);
assert.deepEqual(
  nextTimelineDeleteConfirm('tl-a', 'tl-b'),
  { armedId: 'tl-b', shouldDelete: false },
  'arming another timeline moves the arm without deleting the first',
);
assert.deepEqual(
  nextTimelineDeleteConfirm('tl-b', 'tl-b'),
  { armedId: null, shouldDelete: true },
  'second click on the armed timeline deletes and disarms',
);
// After expiry the arm resets to null, so the next click only re-arms.
assert.deepEqual(
  nextTimelineDeleteConfirm(null, 'tl-b'),
  { armedId: 'tl-b', shouldDelete: false },
  'click after expiry re-arms instead of deleting',
);

console.log('timelineDeleteConfirm.verify: ok');
