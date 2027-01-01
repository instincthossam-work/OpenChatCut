// The Arabic toolbar puts the review button near the left edge, so a physical
// `right: 0` popover opened off-screen at x = -274 in a 1600px window. These
// cases pin the placement rule that replaced it.
import assert from 'node:assert/strict';
import { placeReviewPanel } from './reviewPanelPlacement';

const base = {
  panelWidth: 360,
  panelHeight: 235,
  viewportWidth: 1600,
  viewportHeight: 1000,
};

// An anchor near the left edge stays fully inside, not off the left side.
assert.deepEqual(placeReviewPanel({ ...base, anchorLeft: 12, anchorBottom: 60 }), { left: 12, top: 66 });

// An anchor past the right edge is pulled back so the panel's right edge lands
// at the margin.
assert.deepEqual(placeReviewPanel({ ...base, anchorLeft: 1500, anchorBottom: 60 }), { left: 1232, top: 66 });

// A narrow window cannot fit the panel: the left margin wins and the panel is
// not pushed off the left side.
assert.equal(placeReviewPanel({ ...base, viewportWidth: 320, anchorLeft: 4, anchorBottom: 60 }).left, 8);

// Low anchors are lifted so the bottom stays visible.
assert.equal(placeReviewPanel({ ...base, anchorLeft: 100, anchorBottom: 950 }).top, 757);

console.log('reviewPanelPlacement.verify: panel stays inside the viewport for near-left, near-right, narrow and low anchors');
