import assert from 'node:assert/strict';
import { nextMarkerDeleteConfirm } from './markerDeleteConfirm';

assert.deepEqual(
  nextMarkerDeleteConfirm(null, 'marker-a'),
  { armedId: 'marker-a', shouldDelete: false },
  'first click arms without deleting the marker',
);
assert.deepEqual(
  nextMarkerDeleteConfirm('marker-a', 'marker-b'),
  { armedId: 'marker-b', shouldDelete: false },
  'arming another marker moves the arm without deleting the first',
);
assert.deepEqual(
  nextMarkerDeleteConfirm('marker-b', 'marker-b'),
  { armedId: null, shouldDelete: true },
  'second click on the armed marker deletes and disarms',
);
// After expiry the arm resets to null, so the next click only re-arms.
assert.deepEqual(
  nextMarkerDeleteConfirm(null, 'marker-b'),
  { armedId: 'marker-b', shouldDelete: false },
  'click after expiry re-arms instead of deleting',
);

console.log('markerDeleteConfirm.verify: ok');
