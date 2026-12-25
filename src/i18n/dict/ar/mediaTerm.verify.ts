// One term per concept. "الوسائط" is the media word used across the Arabic
// dictionary (media pool, media library, media assets); a lone "الميديا" in the
// settings pane made the same feature read as a different one.
import assert from 'node:assert/strict';
import { AR } from './index';

const offenders = Object.entries(AR)
  .filter(([, value]) => String(value).includes('الميديا'))
  .map(([key]) => key);

assert.deepEqual(offenders, [], `Arabic media term must stay الوسائط: ${offenders.join(', ')}`);
assert.equal(AR['媒体生成'], 'توليد الوسائط', 'media generation uses the established term');

const usages = Object.values(AR).filter((value) => String(value).includes('الوسائط')).length;
assert.ok(usages >= 40, `the established term is widely used (found ${usages})`);

console.log(`mediaTerm.verify: one media term across ${usages} Arabic strings`);
