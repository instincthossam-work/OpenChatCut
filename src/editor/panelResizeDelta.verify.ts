import assert from 'node:assert/strict';
import { panelResizeDelta } from './panelResizeDelta';

// Left to right: the reported delta is already in the panel's terms.
assert.equal(panelResizeDelta(12, 'vertical', 'ltr'), 12);
assert.equal(panelResizeDelta(-12, 'vertical', 'ltr'), -12);
// Arabic mirrors the grid, so dragging right shrinks the panel it belongs to.
assert.equal(panelResizeDelta(12, 'vertical', 'rtl'), -12);
assert.equal(panelResizeDelta(-12, 'vertical', 'rtl'), 12);
// Height never mirrors.
assert.equal(panelResizeDelta(9, 'horizontal', 'rtl'), 9);
assert.equal(panelResizeDelta(-9, 'horizontal', 'rtl'), -9);
// Zero is zero in every direction.
assert.equal(panelResizeDelta(0, 'vertical', 'rtl'), 0);

console.log('panelResizeDelta.verify: ok');
