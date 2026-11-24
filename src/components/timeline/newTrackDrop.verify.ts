// Drag a clip past the outermost lane of its kind → a new lane is created on drop
// (CapCut behaviour), as ONE undo step; video stays above audio.
// npx tsx --tsconfig tsconfig.app.json src/components/timeline/newTrackDrop.verify.ts
import assert from 'node:assert/strict';
import { buildCommands } from '../../editor/storeCommandBuilder';
import { historyReduce, type History } from '../../editor/reduce';
import { activeTimeline, timelineTrackIds, trackAlias, trackKind, type ProjectDoc, type TimelineItem, type TimelineState } from '../../editor/types';
import type { EditorCommands } from '../../editor/store';
import { moveSelectionToNewTrack, newTrackBoundaryY, newTrackOrder, newTrackZoneAt } from './newTrackDrop';
import { commitTimelineDragGesture } from './timelineDragCommit';
import type { Drag } from './timelineUtil';

const clip = (id: string, track: string, startFrame: number, kind: TimelineItem['kind'] = 'video'): TimelineItem => ({
  id, track, startFrame, durationInFrames: 60, name: id, kind, src: `/media/uploads/${id}`,
});

const base: TimelineState = {
  fps: 30, width: 1920, height: 1080, selectedId: null,
  items: [clip('main', 'v1', 0), clip('title', 'v2', 30), clip('music', 'a1', 0, 'audio')],
  trackOrder: ['c1', 'v2', 'v1', 'a1'],
  tracks: { c1: { kind: 'caption' }, v2: { kind: 'video' }, v1: { kind: 'video' }, a1: { kind: 'audio' } },
};
const row = () => 40;

// ── Zone geometry: rows c1 [0,40) v2 [40,80) v1 [80,120) a1 [120,160) ──
assert.equal(newTrackZoneAt(base, row, -6, 'video'), 'above', 'over the ruler = above the top video lane');
assert.equal(newTrackZoneAt(base, row, 20, 'video'), 'above', 'caption row is above the video group');
assert.equal(newTrackZoneAt(base, row, 50, 'video'), null, 'over a video lane = normal lane change');
assert.equal(newTrackZoneAt(base, row, 119, 'video'), null);
assert.equal(newTrackZoneAt(base, row, 120, 'video'), 'below', 'past V1 (into audio) = below the video group');
assert.equal(newTrackZoneAt(base, row, 400, 'video'), 'below', 'empty space under all rows');
assert.equal(newTrackZoneAt(base, row, 100, 'audio'), 'above');
assert.equal(newTrackZoneAt(base, row, 130, 'audio'), null);
assert.equal(newTrackZoneAt(base, row, 170, 'audio'), 'below');
assert.equal(newTrackBoundaryY(base, row, 'video', 'above'), 40);
assert.equal(newTrackBoundaryY(base, row, 'video', 'below'), 120);
assert.equal(newTrackOrder(base, 'video', 'above'), 2, 'video orders count bottom-up: top = count');
assert.equal(newTrackOrder(base, 'video', 'below'), 0);
assert.equal(newTrackOrder(base, 'audio', 'below'), 1);

function harness(state: TimelineState) {
  const doc = {
    version: 3, assets: [], mediaFolders: [], activeTimelineId: 'tl1',
    timelines: [{ ...state, id: 'tl1', name: 'Seq', order: 0 }],
  } as unknown as ProjectDoc;
  let history: History = { past: [], present: doc, future: [] };
  const commands = buildCommands((action) => { history = historyReduce(history, action); }, () => history.present);
  return { commands, timeline: () => activeTimeline(history.present), history: () => history };
}

// ── Drag V1 clip below the last video lane → new bottom video lane, one undo ──
{
  const h = harness(base);
  const next = moveSelectionToNewTrack(base, ['main'], [], 15, 'v1', 'below', 'v_new');
  assert.ok(next, 'move into a new lane is accepted');
  h.commands.applyState(next);
  const state = h.timeline();
  assert.deepEqual(timelineTrackIds(state), ['c1', 'v2', 'v1', 'v_new', 'a1'], 'new video lane sits under V1, above audio');
  assert.equal(trackKind(state, 'v_new'), 'video');
  assert.equal(trackAlias(state, 'v_new'), 'V1');
  const moved = state.items.find((item) => item.id === 'main')!;
  assert.equal(moved.track, 'v_new');
  assert.equal(moved.startFrame, 15, 'horizontal delta still applies');
  assert.equal(h.history().past.length, 1, 'lane + move = one history step');
  h.commands.undo();
  assert.deepEqual(timelineTrackIds(h.timeline()), ['c1', 'v2', 'v1', 'a1'], 'single undo removes the lane');
  assert.equal(h.timeline().items.find((item) => item.id === 'main')?.track, 'v1', 'and restores the clip');
}

// ── Drag V2 clip above the top video lane → new top video lane (renders on top) ──
{
  const next = moveSelectionToNewTrack(base, ['title'], [], 0, 'v2', 'above', 'v_top')!;
  assert.deepEqual(timelineTrackIds(next), ['c1', 'v_top', 'v2', 'v1', 'a1'], 'captions stay on top, new lane tops the video group');
  assert.equal(trackAlias(next, 'v_top'), 'V3');
  assert.equal(next.items.find((item) => item.id === 'title')?.track, 'v_top');
}

// ── Audio clip below the last audio lane → new bottom audio lane ──
{
  const next = moveSelectionToNewTrack(base, ['music'], [], 0, 'a1', 'below', 'a_new')!;
  assert.deepEqual(timelineTrackIds(next), ['c1', 'v2', 'v1', 'a1', 'a_new']);
  assert.equal(trackKind(next, 'a_new'), 'audio');
  assert.equal(next.items.find((item) => item.id === 'music')?.track, 'a_new');
}

// ── Locked source lane: nothing moves and no empty lane is created ──
{
  const locked = { ...base, tracks: { ...base.tracks, v1: { kind: 'video' as const, locked: true } } };
  assert.equal(moveSelectionToNewTrack(locked, ['main'], [], 0, 'v1', 'below', 'v_new'), null);
}

// ── Commit API used by the pointer machine: one applyState, never moveItem ──
{
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const commands = new Proxy({}, {
    get: (_target, property) => (...args: unknown[]) => { calls.push({ method: String(property), args }); },
  }) as EditorCommands;
  const drag: Drag = {
    id: 'main', mode: 'move', baseStart: 0, baseDur: 60, baseTrack: 'v1', baseSrcIn: 0,
    startX: 0, deltaF: 0, targetTrack: 'v1', snapAt: null, newTrack: 'below',
  };
  commitTimelineDragGesture(base, commands, drag, 'selection');
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.method, 'applyState');
  const committed = calls[0]?.args[0] as TimelineState;
  const lane = committed.items.find((item) => item.id === 'main')!.track;
  assert.notEqual(lane, 'v1');
  assert.equal(trackKind(committed, lane), 'video');
  assert.equal(timelineTrackIds(committed).indexOf(lane), timelineTrackIds(committed).indexOf('v1') + 1);
}

console.log('newTrackDrop.verify: drag past outermost lane creates a lane in one undo step');
