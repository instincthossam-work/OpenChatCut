import assert from 'node:assert/strict';
import { nextMediaAssetDeleteConfirm } from './mediaAssetDeleteConfirm';

assert.deepEqual(
  nextMediaAssetDeleteConfirm(null, 'asset-a'),
  { armedId: 'asset-a', shouldDelete: false },
  'first click arms without deleting',
);
assert.deepEqual(
  nextMediaAssetDeleteConfirm('asset-a', 'asset-a'),
  { armedId: null, shouldDelete: true },
  'second click on the armed asset deletes and disarms',
);
assert.deepEqual(
  nextMediaAssetDeleteConfirm('asset-a', 'asset-b'),
  { armedId: 'asset-b', shouldDelete: false },
  'arming another asset moves the arm without deleting the first',
);
// After expiry (or menu close) the arm resets to null, so the next click
// only re-arms instead of deleting.
assert.deepEqual(
  nextMediaAssetDeleteConfirm(null, 'asset-a'),
  { armedId: 'asset-a', shouldDelete: false },
  'click after expiry re-arms instead of deleting',
);

console.log('mediaAssetDeleteConfirm.verify: ok');
