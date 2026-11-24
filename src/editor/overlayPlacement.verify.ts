// Library "+" on a template must land OVER the picture at the playhead (CapCut
// behaviour) instead of being appended to the end of V1, and stay one undo step.
// npx tsx src/editor/overlayPlacement.verify.ts
import assert from 'node:assert/strict';
import type { Tpl } from '../types';
import { buildCommands } from './storeCommandBuilder';
import { historyReduce, type History } from './reduce';
import { planOverlayPlacement } from './overlayPlacement';
import { activeTimeline, trackAlias, type ProjectDoc, type TimelineItem, type TimelineState } from './types';

const tpl: Tpl = {
  id: 'lower-third', name: 'Lower third', category: 'title', width: 1920, height: 1080, fps: 30,
  durationInFrames: 90, props: { title: 'Hi' }, propSchema: [], thumb: null,
  code: 'export default function C(){return null}',
};

const video = (id: string, track: string, startFrame: number, durationInFrames: number): TimelineItem => ({
  id, track, startFrame, durationInFrames, name: id, kind: 'video', src: `/media/uploads/${id}.mp4`,
});

function doc(timeline: Partial<TimelineState>): ProjectDoc {
  return {
    version: 3, assets: [], mediaFolders: [], activeTimelineId: 'tl1',
    timelines: [{
      id: 'tl1', name: 'Seq', order: 0, fps: 30, width: 1920, height: 1080, selectedId: null,
      items: [], trackOrder: ['v1'], tracks: { v1: { kind: 'video' } }, ...timeline,
    }],
  } as unknown as ProjectDoc;
}

function harness(initial: ProjectDoc) {
  let history: History = { past: [], present: initial, future: [] };
  const commands = buildCommands((action) => { history = historyReduce(history, action); }, () => history.present);
  return { commands, timeline: () => activeTimeline(history.present), history: () => history };
}

const added = (state: TimelineState) => state.items.find((item) => item.kind === 'motion-graphic');

// 1. Video on V1 + empty V2 above: lands on V2 at the playhead, not after the video.
{
  const h = harness(doc({
    items: [video('main', 'v1', 0, 300)],
    trackOrder: ['v2', 'v1'], tracks: { v1: { kind: 'video' }, v2: { kind: 'video' } },
  }));
  h.commands.addMotionGraphic(tpl, { startFrame: 120, layer: 'overlay' });
  const mg = added(h.timeline());
  assert.equal(mg?.track, 'v2', 'overlay goes to the free lane above the main video');
  assert.equal(mg?.startFrame, 120, 'overlay starts at the playhead');
  assert.equal(h.history().past.length, 1, 'one undo step');
}

// 2. Only V1 exists: a new lane is created ABOVE it, in the same undo step.
{
  const h = harness(doc({ items: [video('main', 'v1', 0, 300)] }));
  h.commands.addMotionGraphic(tpl, { startFrame: 45, layer: 'overlay' });
  const state = h.timeline();
  const mg = added(state);
  assert.ok(mg && mg.track !== 'v1', 'not appended on V1');
  assert.equal(mg?.startFrame, 45);
  assert.equal(state.trackOrder?.[0], mg?.track, 'new lane is the top video lane (renders on top)');
  assert.equal(trackAlias(state, mg!.track), 'V2');
  assert.equal(h.history().past.length, 1, 'track + clip = one undo step');
  h.commands.undo();
  assert.deepEqual(h.timeline().trackOrder, ['v1'], 'one undo removes the clip AND the created lane');
  assert.equal(h.timeline().items.length, 1);
}

// 3. V2 occupied at the playhead (but free elsewhere) → new lane on top; V2 untouched.
{
  const h = harness(doc({
    items: [video('main', 'v1', 0, 300), video('broll', 'v2', 100, 60)],
    trackOrder: ['v2', 'v1'], tracks: { v1: { kind: 'video' }, v2: { kind: 'video' } },
  }));
  h.commands.addMotionGraphic(tpl, { startFrame: 120, layer: 'overlay' });
  const state = h.timeline();
  const mg = added(state)!;
  assert.ok(mg.track !== 'v1' && mg.track !== 'v2', 'occupied lane is skipped');
  assert.equal(state.trackOrder?.[0], mg.track, 'created above the occupied lane');
  assert.equal(trackAlias(state, mg.track), 'V3');
  assert.equal(mg.startFrame, 120);
}

// 3b. Free lane but locked / hidden → skipped.
{
  const base = {
    items: [video('main', 'v1', 0, 300)],
    trackOrder: ['v2', 'v1'],
  };
  for (const flag of ['locked', 'hidden'] as const) {
    const plan = planOverlayPlacement({
      ...doc({ ...base, tracks: { v1: { kind: 'video' }, v2: { kind: 'video', [flag]: true } } }).timelines[0]!,
    }, 90, 10);
    assert.equal(plan.newTrack, true, `${flag} lane is not used for the overlay`);
  }
}

// 3c. The occupied interval is half-open: an overlay can start where V2's clip ends.
{
  const plan = planOverlayPlacement({
    ...doc({
      items: [video('main', 'v1', 0, 300), video('broll', 'v2', 0, 120)],
      trackOrder: ['v2', 'v1'], tracks: { v1: { kind: 'video' }, v2: { kind: 'video' } },
    }).timelines[0]!,
  }, 90, 120);
  assert.deepEqual(plan, { track: 'v2', startFrame: 120 });
}

// 4. Empty timeline → V1 at 0 (as before), whatever the playhead says.
{
  const h = harness(doc({}));
  h.commands.addMotionGraphic(tpl, { startFrame: 17, layer: 'overlay' });
  const mg = added(h.timeline());
  assert.equal(mg?.track, 'v1');
  assert.equal(mg?.startFrame, 0);
  assert.deepEqual(h.timeline().trackOrder, ['v1'], 'no lane created on an empty timeline');
}

// 5. Audio-only project → the overlay sits on V1 at the playhead.
{
  const h = harness(doc({
    items: [{ id: 'bgm', track: 'a1', startFrame: 0, durationInFrames: 900, name: 'bgm', kind: 'audio', src: '/x.mp3' }],
    trackOrder: ['v1', 'a1'], tracks: { v1: { kind: 'video' }, a1: { kind: 'audio' } },
  }));
  h.commands.addMotionGraphic(tpl, { startFrame: 300, layer: 'overlay' });
  const mg = added(h.timeline());
  assert.equal(mg?.track, 'v1');
  assert.equal(mg?.startFrame, 300);
}

// 6. Without `layer: 'overlay'` (agent tools, timeline drops) the old placement stays.
{
  const h = harness(doc({ items: [video('main', 'v1', 0, 300)] }));
  h.commands.addMotionGraphic(tpl);
  const mg = added(h.timeline());
  assert.equal(mg?.track, 'v1', 'default path still targets V1');
  assert.equal(mg?.startFrame, 300, 'default path still appends at the track end');
}

// 7. `newTrack` on library/media adds: lane + clip in one step at the requested edge.
{
  const h = harness(doc({ items: [video('main', 'v1', 0, 300)] }));
  h.commands.addMotionGraphic(tpl, { startFrame: 10, newTrack: { order: 0 } });
  const state = h.timeline();
  const mg = added(state)!;
  assert.equal(state.trackOrder?.at(-1), mg.track, 'order 0 = new bottom video lane');
  assert.equal(trackAlias(state, mg.track), 'V1');
  assert.equal(h.history().past.length, 1);
  h.commands.undo();
  assert.deepEqual(h.timeline().trackOrder, ['v1']);
}

console.log('overlayPlacement.verify: overlay-at-playhead, new lane, empty timeline, single undo OK');
