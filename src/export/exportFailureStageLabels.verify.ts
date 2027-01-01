// The export dialog prints t(failure.stage) straight from a machine token, so
// every ExportFailureStage needs a value in both locales. Without one the row
// reads «destination · قابل لإعادة المحاولة» — an English word inside an
// Arabic sentence.
import assert from 'node:assert/strict';
import { AR } from '../i18n/dict/ar';
import { EN } from '../i18n/dict/en';
import type { ExportFailureStage } from './exportFailure';

const STAGES: ExportFailureStage[] = [
  'preflight', 'queue', 'render', 'encode', 'destination', 'upload', 'cancel', 'timeout', 'cleanup',
];

for (const stage of STAGES) {
  const ar = AR[stage];
  const en = EN[stage];
  assert.ok(ar && ar.trim().length > 0, `no Arabic value for the export stage «${stage}»`);
  assert.notEqual(ar, stage, `the Arabic value for «${stage}» is the machine token itself`);
  assert.ok(en && en.trim().length > 0, `no English value for the export stage «${stage}»`);
}
assert.equal(AR['destination'], 'الوجهة');
assert.equal(EN['destination'], 'Destination');
console.log(`exportFailureStageLabels.verify: all ${STAGES.length} export failure stages read in Arabic and English`);
