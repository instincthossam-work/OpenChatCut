// Guards the RTL chrome rules: corner-anchored surfaces outside the timeline
// must mirror under dir="rtl", while the timeline itself must stay LTR so time
// keeps flowing left to right.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync('src/index.css', 'utf8');

const mustMirror = [
  '.cc-preview-hover-frame',
  '.cc-window-controls',
  '.cc-skill-actions',
  '.cc-template-favorite',
  '.cc-template-more',
  '.cc-media-sort-menu',
  '.cc-asset-duration',
  '.cc-asset-ratio',
  '.cc-asset-kind-mark',
  '.cc-asset-favorite',
  '.cc-asset-audio-mark',
  '.cc-asset-preview-failed',
  '.cc-asset-more',
  '.cc-asset-transcribe',
  '.cc-asset-used-dot',
  '.cc-transcript-viewer-panel',
  '.cc-tx-popover',
  '.cc-tip',
];
const missing = mustMirror.filter((selector) => !new RegExp(`\\[dir="rtl"\\][^{]*${selector.replace('.', '\\.')}`).test(css));
assert.deepEqual(missing, [], `RTL mirror rules missing for: ${missing.join(', ')}`);

// Time never mirrors: the timeline, its ruler and timecodes are pinned to LTR.
for (const selector of ['.cc-timeline', '.cc-timeline-ruler', '.cc-timeline-timecode']) {
  const rule = new RegExp(`\\[dir="rtl"\\][^{]*${selector.replace('.', '\\.')}[^{]*\\{[^}]*direction:\\s*ltr`);
  assert.ok(rule.test(css), `${selector} must stay direction:ltr under RTL`);
}

// Machine-readable tokens stay LTR inside Arabic copy so values never reorder.
for (const selector of ['.cc-cap-cue-time', '.cc-cap-time-field', '.cc-asset-duration']) {
  const rule = new RegExp(`\\[dir="rtl"\\][^{]*${selector.replace('.', '\\.')}[^{]*\\{[^}]*direction:\\s*ltr`);
  assert.ok(rule.test(css), `${selector} must keep direction:ltr under RTL`);
}

// The mirror block must not touch timeline internals: their badges live inside
// an LTR subtree and must keep their original anchors.
for (const selector of ['.cc-clip-muted-indicator', '.cc-timeline-clip']) {
  const mirrored = new RegExp(`\\[dir="rtl"\\][^{]*${selector.replace('.', '\\.')}`);
  assert.ok(!mirrored.test(css), `${selector} sits inside the LTR timeline and must not be mirrored`);
}

console.log(`rtlChrome.verify: ${mustMirror.length} chrome rules mirror, 3 machine tokens stay LTR, timeline stays LTR`);
