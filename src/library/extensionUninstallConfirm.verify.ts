import assert from 'node:assert/strict';
import { nextExtensionUninstallConfirm } from './extensionUninstallConfirm';

assert.deepEqual(
  nextExtensionUninstallConfirm(null, 'pack-a'),
  { armedId: 'pack-a', shouldUninstall: false },
  'first click arms without uninstalling',
);
assert.deepEqual(
  nextExtensionUninstallConfirm('pack-a', 'pack-a'),
  { armedId: null, shouldUninstall: true },
  'second click on the armed pack uninstalls and disarms',
);
assert.deepEqual(
  nextExtensionUninstallConfirm('pack-a', 'pack-b'),
  { armedId: 'pack-b', shouldUninstall: false },
  'arming another pack moves the arm without uninstalling the first',
);
// After expiry the arm resets to null, so the next click only re-arms.
assert.deepEqual(
  nextExtensionUninstallConfirm(null, 'pack-a'),
  { armedId: 'pack-a', shouldUninstall: false },
  'click after expiry re-arms instead of uninstalling',
);

console.log('extensionUninstallConfirm.verify: ok');
