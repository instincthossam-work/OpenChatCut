import assert from 'node:assert/strict';
import { nextSkillDeleteConfirm } from './skillDeleteConfirm';

assert.deepEqual(
  nextSkillDeleteConfirm(null, 'skill-a'),
  { armedId: 'skill-a', shouldDelete: false },
  'first click arms without deleting',
);
assert.deepEqual(
  nextSkillDeleteConfirm('skill-a', 'skill-a'),
  { armedId: null, shouldDelete: true },
  'second click on the armed skill deletes and disarms',
);
assert.deepEqual(
  nextSkillDeleteConfirm('skill-a', 'skill-b'),
  { armedId: 'skill-b', shouldDelete: false },
  'arming another skill moves the arm without deleting the first',
);
// After expiry the arm resets to null, so the next click only re-arms.
assert.deepEqual(
  nextSkillDeleteConfirm(null, 'skill-a'),
  { armedId: 'skill-a', shouldDelete: false },
  'click after expiry re-arms instead of deleting',
);

console.log('skillDeleteConfirm.verify: ok');
