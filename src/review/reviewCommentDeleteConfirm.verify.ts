import assert from 'node:assert/strict';
import { nextReviewCommentDeleteConfirm } from './reviewCommentDeleteConfirm';

assert.deepEqual(
  nextReviewCommentDeleteConfirm(null, 'comment-a'),
  { armedId: 'comment-a', shouldDelete: false },
  'first click arms without deleting',
);
assert.deepEqual(
  nextReviewCommentDeleteConfirm('comment-a', 'comment-b'),
  { armedId: 'comment-b', shouldDelete: false },
  'arming another comment moves the arm without deleting the first',
);
assert.deepEqual(
  nextReviewCommentDeleteConfirm('comment-b', 'comment-b'),
  { armedId: null, shouldDelete: true },
  'second click on the armed comment deletes and disarms',
);
// After expiry the arm resets to null, so the next click only re-arms.
assert.deepEqual(
  nextReviewCommentDeleteConfirm(null, 'comment-b'),
  { armedId: 'comment-b', shouldDelete: false },
  'click after expiry re-arms instead of deleting',
);

console.log('reviewCommentDeleteConfirm.verify: ok');
