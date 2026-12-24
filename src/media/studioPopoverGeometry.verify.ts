import assert from 'node:assert/strict';
import { studioPopoverGeometry } from './studioPopoverGeometry';

for (const width of [320, 800, 950, 1280, 1920]) {
  for (const height of [320, 800]) {
    for (const rtl of [false, true]) {
      for (const anchor of [{ left: 4, right: 32, bottom: 80 },
        { left: width - 40, right: width - 8, bottom: height - 20 }]) {
        const box = studioPopoverGeometry(anchor, { width, height }, rtl);
        assert.ok(box.left >= 8);
        assert.ok(box.top >= 8);
        assert.ok(box.left + box.width <= width - 8);
        assert.ok(box.top + box.maxHeight <= height - 8);
        assert.ok(box.width <= 420);
        assert.ok(box.maxHeight >= 192);
      }
    }
  }
}
const anchor = { left: 600, right: 628, bottom: 85 };
assert.equal(studioPopoverGeometry(anchor, { width: 1280, height: 800 }, false).left, 600);
assert.equal(studioPopoverGeometry(anchor, { width: 1280, height: 800 }, true).left, 208);
console.log('Studio viewport popover geometry: 40 LTR/RTL cases passed');
