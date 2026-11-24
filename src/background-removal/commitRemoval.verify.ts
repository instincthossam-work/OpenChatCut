// Background-removal commit: new alpha asset in the pool, optional clip replacement, ONE undo step.
// npx tsx src/background-removal/commitRemoval.verify.ts
import assert from 'node:assert/strict';
import { buildCommands } from '../editor/storeCommandBuilder';
import { historyReduce, type History } from '../editor/reduce';
import { activeTimeline, type MediaAsset, type ProjectDoc, type TimelineItem } from '../editor/types';
import { REMOVE_BACKGROUND_UNDO_LABEL, backgroundRemovalActions, commitBackgroundRemoval, lockedTrackIds } from './commitRemoval';

const clip: TimelineItem = {
  id: 'clip1', track: 'v1', startFrame: 30, durationInFrames: 90, srcInFrame: 15, name: 'talk.mp4', kind: 'video',
  src: '/media/uploads/talk.mp4', width: 1920, height: 1080,
  transform: { x: 0.1, y: 0, scale: 0.8, rotation: 0 },
} as TimelineItem;

const source: MediaAsset = {
  id: 'src-asset', name: 'talk.mp4', kind: 'video', src: '/media/uploads/talk.mp4', durationInFrames: 300, width: 1920, height: 1080,
};

const cutout: MediaAsset = {
  id: 'nobg-asset', name: 'talk-nobg.webm', sourceFilename: 'talk-nobg.webm', kind: 'video',
  src: '/media/uploads/talk-nobg.webm', durationInFrames: 300, width: 1920, height: 1080,
};

function doc(locked = false): ProjectDoc {
  return {
    version: 3, assets: [source], mediaFolders: [], activeTimelineId: 'tl1',
    timelines: [{
      id: 'tl1', name: 'Seq', order: 0, fps: 30, width: 1920, height: 1080, selectedId: null,
      items: [clip], trackOrder: ['v1'], tracks: { v1: { kind: 'video', ...(locked ? { locked: true } : {}) } },
    }],
  } as unknown as ProjectDoc;
}

function harness(initial: ProjectDoc) {
  let history: History = { past: [], present: initial, future: [] };
  let dispatches = 0;
  const commands = buildCommands((action) => { dispatches += 1; history = historyReduce(history, action); }, () => history.present);
  return { commands, history: () => history, dispatches: () => dispatches, timeline: () => activeTimeline(history.present) };
}

// 1. Action list: add-only vs add + relink.
assert.deepEqual(backgroundRemovalActions(cutout, 30).map((a) => a.type), ['addAsset']);
const replaceActions = backgroundRemovalActions(cutout, 30, 'clip1');
assert.deepEqual(replaceActions.map((a) => a.type), ['addAsset', 'relinkTimelineItem']);
assert.equal((replaceActions[1] as { src?: string }).src, cutout.src);

// 2. Add-only: one dispatch, one history entry, clip untouched, undo removes the asset.
{
  const h = harness(doc());
  const result = commitBackgroundRemoval(h.commands, cutout, 30, { items: h.timeline().items });
  assert.deepEqual(result, { assetId: 'nobg-asset' });
  assert.equal(h.dispatches(), 1);
  assert.equal(h.history().past.length, 1);
  assert.ok(h.history().present.assets.some((a) => a.id === 'nobg-asset'));
  assert.equal(h.timeline().items[0]?.src, clip.src);
  h.commands.undo();
  assert.ok(!h.history().present.assets.some((a) => a.id === 'nobg-asset'));
}

// 3. Replace: asset added AND clip relinked in the same entry; edits and timing are kept.
{
  const h = harness(doc());
  const result = commitBackgroundRemoval(h.commands, cutout, 30, {
    replaceItemId: 'clip1', items: h.timeline().items, lockedTracks: lockedTrackIds(h.timeline().tracks),
  });
  assert.deepEqual(result, { assetId: 'nobg-asset', replacedItemId: 'clip1' });
  assert.equal(h.dispatches(), 1, 'exactly one dispatch');
  assert.equal(h.history().past.length, 1, 'exactly one undo entry');
  const replaced = h.timeline().items.find((item) => item.id === 'clip1');
  assert.equal(replaced?.src, cutout.src);
  assert.equal(replaced?.startFrame, 30);
  assert.equal(replaced?.durationInFrames, 90);
  assert.equal(replaced?.srcInFrame, 15, 'source in-point is kept (same timing as the original)');
  assert.deepEqual(replaced?.transform, clip.transform, 'transform survives (unlike replaceMedia)');
  assert.ok(h.history().present.assets.some((a) => a.id === 'nobg-asset'));
  h.commands.undo();
  assert.equal(h.timeline().items[0]?.src, clip.src, 'one undo restores the original source');
  assert.ok(!h.history().present.assets.some((a) => a.id === 'nobg-asset'), 'and removes the new asset');
  assert.equal(h.history().past.length, 0);
  h.commands.redo();
  assert.equal(h.timeline().items[0]?.src, cutout.src, 'redo re-applies both');
}

// 4. Locked track / vanished clip: asset still added, no replacement, still one entry.
{
  const h = harness(doc(true));
  const result = commitBackgroundRemoval(h.commands, cutout, 30, {
    replaceItemId: 'clip1', items: h.timeline().items, lockedTracks: lockedTrackIds(h.timeline().tracks),
  });
  assert.deepEqual(result, { assetId: 'nobg-asset' });
  assert.equal(h.timeline().items[0]?.src, clip.src);
  assert.equal(h.history().past.length, 1);
}
{
  const h = harness(doc());
  const result = commitBackgroundRemoval(h.commands, cutout, 30, { replaceItemId: 'gone', items: h.timeline().items });
  assert.deepEqual(result, { assetId: 'nobg-asset' });
  assert.equal(h.history().past.length, 1);
}
assert.equal(REMOVE_BACKGROUND_UNDO_LABEL, 'Remove background');
assert.deepEqual([...lockedTrackIds({ a: { locked: true }, b: {}, c: undefined })], ['a']);

console.log('background-removal commit (one undo) checks passed');
