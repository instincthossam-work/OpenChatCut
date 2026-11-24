// An empty timeline used to draw placeholder labels 0/10/20/30/40 s at fixed
// 25% steps while drops and seeks used the real default zoom (~0.14 px/frame),
// so a clip dropped "at 4 s" landed at ~23 s. The ruler must label the same
// frame↔pixel scale that frameFromClientX uses, empty or not.
// Run: npx tsx --tsconfig tsconfig.app.json src/components/timeline/timelineRulerEmpty.verify.tsx
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultTimelineZoom } from '../../editor/timelineZoom';
import type { TimelineState } from '../../editor/types';
import { TimelineRuler } from './TimelineRuler';
import {
  HEADER_W, MIN_TIME_ZOOM, PX_PER_FRAME, RULER_LABEL_MIN_PX,
  rulerMajorSeconds, rulerMinorCount, timelineFrameWindow,
} from './timelineUtil';

const fps = 30;
const viewportWidth = 1210;
const px = PX_PER_FRAME * defaultTimelineZoom(fps, PX_PER_FRAME, RULER_LABEL_MIN_PX, { min: MIN_TIME_ZOOM, max: 6 });
const majorFrames = Math.round(rulerMajorSeconds(px, fps) * fps);
const minorFrames = Math.max(1, Math.round(majorFrames / (rulerMinorCount(majorFrames / fps) + 1)));
const state = { fps, items: [], tracks: {}, markers: [] } as unknown as TimelineState;
const noop = () => undefined;

const html = renderToStaticMarkup(
  <TimelineRuler
    state={state} px={px}
    majorFrames={majorFrames} minorFrames={minorFrames} minorTicksPerMajor={Math.round(majorFrames / minorFrames) - 1}
    rulerEndFrame={Math.ceil((viewportWidth - HEADER_W) / px)}
    visibleWindow={timelineFrameWindow(0, viewportWidth, px)}
    pickMode={false} startPick={noop} seekTo={noop}
    rulerTimecodeRef={{ current: null }} playheadFrame={0}
    zoneIn={null} zoneOut={null} markers={[]} onEditMarker={noop} pinnedMarkerId={null}
  />,
);

assert.doesNotMatch(html, /left:\s*\d+%/, 'labels must not sit at fixed percentages of the ruler');
const labels = [...html.matchAll(/left:([\d.]+)px;top:0[^>]*><div[^>]*><\/div><span[^>]*>([^<]+)<\/span>/g)]
  .map((match) => ({ left: Number(match[1]), text: match[2] }));
assert.ok(labels.length >= 3, `expected several major labels, got ${labels.length}`);
const seconds = (text: string) => {
  const minutes = /^(\d+):(\d\d)$/.exec(text);
  return minutes ? Number(minutes[1]) * 60 + Number(minutes[2]) : Number(text);
};
for (const label of labels) {
  // TimelineLane drop: frame = round((clientX - innerLeft - HEADER_W) / px).
  const dropFrame = Math.round(label.left / px);
  assert.ok(
    Math.abs(dropFrame / fps - seconds(label.text)) < 0.05,
    `label ${label.text} at ${label.left}px must be where a drop lands (${dropFrame / fps}s)`,
  );
}

console.log(`timelineRulerEmpty.verify: empty ruler labels match the drop scale (${labels.map((l) => l.text).join(', ')})`);
