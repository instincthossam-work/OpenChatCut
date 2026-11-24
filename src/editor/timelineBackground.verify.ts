// Server timeline renders (ProRes mezzanine, server-routed MP4, agent stills)
// never pass `transparent`, so the composition used to paint the editor's
// preview checkerboard into exported video behind titles and gaps, while the
// browser exporter produced black. The grid is preview-only.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PREVIEW_GRID, timelineBackground } from './timelineBackground';

assert.equal(timelineBackground(false, false), PREVIEW_GRID, 'the editor preview keeps the checkerboard');
assert.equal(timelineBackground(undefined, false), PREVIEW_GRID);
assert.equal(timelineBackground(undefined, true), '#000', 'an opaque render (server full-timeline export) is black, not a checkerboard');
assert.equal(timelineBackground(false, true), '#000', 'browser export (transparent:false) is black too');
assert.equal(timelineBackground(true, true), undefined, 'alpha renders (ProRes 4444 / WebM alpha) stay transparent');
assert.equal(timelineBackground(true, false), undefined, 'nested sequences composite over their parent');

const composition = readFileSync(new URL('./TimelineComposition.tsx', import.meta.url), 'utf8');
assert.match(composition, /background: timelineBackground\(transparent, environment\.isRendering\)/,
  'the timeline root must take its base layer from timelineBackground');
assert.doesNotMatch(composition, /repeating-conic-gradient/, 'no other checkerboard may be painted by the composition');
const render = readFileSync(new URL('../../remotion/render.mjs', import.meta.url), 'utf8');
assert.match(render, /serverInputProps\(\{ state, project, timelineId \}\)/,
  'renderTimeline stays opaque (no transparent flag), which is the case this guards');

console.log('timelineBackground.verify: checkerboard is preview-only; opaque renders are black');
