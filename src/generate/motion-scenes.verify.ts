import assert from 'node:assert/strict';
import {
  MOTION_BULK_HISTORY_LIMIT, addScene, createMotionBulkUndo, distributeScript,
  duplicateScene, emptyMotionBulkHistory, fitScenesToAudio, motionCrossfadeSeconds,
  motionDraftTotal, moveScene, nextSceneDeleteConfirm,
  pushMotionBulkHistory, redoMotionBulk, redoMotionBulkHistory,
  removeScene, undoMotionBulk, undoMotionBulkHistory, updateScene,
  type MotionSceneDraft,
} from './motion-scenes';

let seq = 0;
const makeId = () => `s${++seq}`;
const img = '/media/uploads/a.png';

let scenes: MotionSceneDraft[] = [];
scenes = addScene(scenes, img, 'a.png', makeId);
scenes = addScene(scenes, '/media/uploads/b.png', 'b.png', makeId);
assert.equal(scenes.length, 2);

// Same image twice = two independent instances.
scenes = duplicateScene(scenes, scenes[0].id, makeId);
assert.equal(scenes.length, 3);
assert.equal(scenes[1].src, img);
assert.notEqual(scenes[1].id, scenes[0].id);
scenes = updateScene(scenes, scenes[1].id, { caption: 'نفس الصورة، كلام تاني' });
assert.equal(scenes[0].caption, '');
assert.equal(scenes[1].caption, 'نفس الصورة، كلام تاني');

// Reorder, with bounds as no-ops.
const firstId = scenes[0].id;
scenes = moveScene(scenes, firstId, 1);
assert.equal(scenes[1].id, firstId);
assert.equal(moveScene(scenes, scenes[0].id, -1), scenes);
assert.equal(moveScene(scenes, scenes[2].id, 1), scenes);
assert.equal(moveScene(scenes, 'missing', 1), scenes);

// Remove + cap.
scenes = removeScene(scenes, firstId);
assert.equal(scenes.length, 2);
let many: MotionSceneDraft[] = [];
for (let i = 0; i < 15; i++) many = addScene(many, img, 'a.png', makeId);
assert.equal(many.length, 12, 'scene cap');
assert.equal(duplicateScene(many, many[0].id, makeId), many, 'duplicate respects cap');

// Script distribution keeps instance order and caps caption length.
const scripted = distributeScript(scenes, 'السطر الأول\nالسطر الثاني\nسطر زيادة');
assert.equal(scripted[0].caption, 'السطر الأول');
assert.equal(scripted[1].caption, 'السطر الثاني');
assert.equal(distributeScript(scenes, '   '), scenes);

// Total accounts for crossfade overlap and per-scene overrides.
assert.equal(motionDraftTotal([], 5), 0);
assert.equal(motionDraftTotal(scenes, 5), 9.5);
assert.equal(motionDraftTotal(updateScene(scenes, scenes[0].id, { seconds: 2 }), 5), 6.5);

// Transition speed: overlap seconds per speed, totals and audio fit follow.
assert.equal(motionCrossfadeSeconds('fast'), 0.2);
assert.equal(motionCrossfadeSeconds('normal'), 0.5);
assert.equal(motionCrossfadeSeconds('slow'), 0.8);
assert.equal(motionCrossfadeSeconds(), 0.5);
assert.equal(motionDraftTotal(scenes, 5, motionCrossfadeSeconds('slow')), 9.2);
assert.equal(motionDraftTotal(scenes, 5, motionCrossfadeSeconds('fast')), 9.8);

// Fit to audio: exact audible length, caption-weighted.
const voiced = distributeScript(
  addScene(addScene([], img, 'a.png', makeId), img, 'a.png', makeId),
  'قصير\nدي جملة أطول بكتير من الأولى وفيها كلام أكتر يتقال',
);
const fitted = fitScenesToAudio(voiced, 11.5);
assert.ok(fitted);
const fittedTotal = motionDraftTotal(fitted, 5);
assert.ok(Math.abs(fittedTotal - 11.5) < 1e-9, `fitted total ${fittedTotal}`);
assert.ok((fitted[1].seconds as number) > (fitted[0].seconds as number), 'longer caption, more time');
for (const s of fitted) {
  assert.ok((s.seconds as number) >= 1 && (s.seconds as number) <= 30);
}

// Equal captions split evenly (plus crossfade compensation).
const even = fitScenesToAudio(
  [0, 1, 2].reduce((acc) => addScene(acc, img, 'a.png', makeId), [] as MotionSceneDraft[]),
  14,
);
assert.ok(even);
assert.ok(Math.abs(motionDraftTotal(even, 5) - 14) < 1e-9);

// Bounds pinning: a huge caption cannot push a scene past 30s.
const skewed = fitScenesToAudio(
  distributeScript(
    addScene(addScene([], img, 'a.png', makeId), img, 'a.png', makeId),
    `x\n${'طويل '.repeat(50)}`,
  ),
  40,
);
assert.ok(skewed);
assert.ok((skewed[1].seconds as number) <= 30);
assert.ok(Math.abs(motionDraftTotal(skewed, 5) - 40) < 1e-9);

// Infeasible audio is refused, not silently mangled.
assert.equal(fitScenesToAudio(voiced, 0), null);
assert.equal(fitScenesToAudio(voiced, -3), null);
assert.equal(fitScenesToAudio(voiced, Number.NaN), null);
assert.equal(fitScenesToAudio(voiced, 1), null, 'shorter than scene minimums');
assert.equal(fitScenesToAudio(voiced, 61), null, 'longer than 2 scenes can hold');
assert.equal(fitScenesToAudio([], 10), null);
const fittedSlow = fitScenesToAudio(voiced, 11.5, motionCrossfadeSeconds('slow'));
assert.ok(fittedSlow);
assert.ok(Math.abs(motionDraftTotal(fittedSlow, 5, 0.8) - 11.5) < 1e-9,
  'audio fit compensates the slow overlap');
assert.equal(fitScenesToAudio(many, 121), null, 'past whole-clip limit');


// Bulk undo/redo: script distribution and audio fit are reversible,
// but only until the scenes change any other way.
const bulkBefore = distributeScript(voiced, 'قديمة واحد\nقديمة اتنين');
const bulkAfter = distributeScript(bulkBefore, 'جديدة واحد\nجديدة اتنين');
const bulkUndo = createMotionBulkUndo('script', bulkBefore, bulkAfter);
assert.ok(bulkUndo);
assert.equal(undoMotionBulk(bulkAfter, bulkUndo), bulkBefore);
assert.equal(redoMotionBulk(bulkBefore, bulkUndo), bulkAfter);
// A manual edit after the rewrite disables both directions.
const edited = updateScene(bulkAfter, bulkAfter[0].id, { caption: 'تعديل يدوي' });
assert.equal(undoMotionBulk(edited, bulkUndo), null);
assert.equal(redoMotionBulk(edited, bulkUndo), null);
assert.equal(undoMotionBulk(bulkAfter, null), null);
// A rewrite that changes nothing offers no undo.
assert.equal(createMotionBulkUndo('script', bulkBefore, bulkBefore), null);
assert.equal(
  createMotionBulkUndo('script', bulkBefore, distributeScript(bulkBefore, 'قديمة واحد\nقديمة اتنين')),
  null, 'identical captions = no-op rewrite',
);
const fitUndo = createMotionBulkUndo('audio-fit', voiced, fitted);
assert.ok(fitUndo);
assert.equal(undoMotionBulk(fitted, fitUndo), voiced);

// Scene deletion is reversible too, including deleting the last scene:
// undo restores the scene with its caption/motion/duration, redo
// deletes it again, and a later manual edit disables both.
const deleteBefore = updateScene(bulkBefore, bulkBefore[0].id,
  { motion: 'pan-left', seconds: 3.5 });
const deleteAfter = removeScene(deleteBefore, deleteBefore[0].id);
const deleteUndo = createMotionBulkUndo('scene-delete', deleteBefore, deleteAfter);
assert.ok(deleteUndo);
assert.equal(undoMotionBulk(deleteAfter, deleteUndo), deleteBefore);
assert.equal(redoMotionBulk(deleteBefore, deleteUndo), deleteAfter);
const lastScene = [deleteBefore[0]];
const emptied = removeScene(lastScene, lastScene[0].id);
const lastUndo = createMotionBulkUndo('scene-delete', lastScene, emptied);
assert.ok(lastUndo);
assert.equal(undoMotionBulk(emptied, lastUndo), lastScene);
assert.equal(createMotionBulkUndo('scene-delete', deleteBefore,
  removeScene(deleteBefore, 'missing')), null, 'deleting nothing = no undo');

// Multi-step history: consecutive bulk rewrites undo/redo step by step
// in order, each step reporting its own kind for the label.
const h0 = bulkBefore;
const h1 = distributeScript(h0, 'خطوة واحد\nخطوة واحد ب');
const h2 = removeScene(h1, h1[1].id);
const h3 = distributeScript(h2, 'خطوة تلاتة');
let history = emptyMotionBulkHistory;
history = pushMotionBulkHistory(history, 'script', h0, h1);
history = pushMotionBulkHistory(history, 'scene-delete', h1, h2);
history = pushMotionBulkHistory(history, 'script', h2, h3);
assert.equal(history.past.length, 3);
assert.equal(history.future.length, 0);
// A no-op rewrite leaves the history untouched.
assert.equal(pushMotionBulkHistory(history, 'script', h3, h3), history);

let step = undoMotionBulkHistory(h3, history);
assert.ok(step);
assert.equal(step.scenes, h2);
assert.equal(step.kind, 'script');
step = undoMotionBulkHistory(step.scenes, step.history);
assert.ok(step);
assert.equal(step.scenes, h1);
assert.equal(step.kind, 'scene-delete', 'deleted scene comes back mid-history');
step = undoMotionBulkHistory(step.scenes, step.history);
assert.ok(step);
assert.equal(step.scenes, h0);
assert.equal(step.history.past.length, 0);
assert.equal(step.history.future.length, 3);
assert.equal(undoMotionBulkHistory(h0, step.history), null, 'nothing left to undo');

// Redo walks back up in the original order.
let redoStep = redoMotionBulkHistory(h0, step.history);
assert.ok(redoStep);
assert.equal(redoStep.scenes, h1);
assert.equal(redoStep.kind, 'script');
redoStep = redoMotionBulkHistory(redoStep.scenes, redoStep.history);
assert.ok(redoStep);
assert.equal(redoStep.scenes, h2);
assert.equal(redoStep.kind, 'scene-delete');

// A manual edit disables both directions at any depth.
const manualEdit = updateScene(h2, h2[0].id, { caption: 'يدوي' });
assert.equal(undoMotionBulkHistory(manualEdit, redoStep.history), null);
assert.equal(redoMotionBulkHistory(manualEdit, redoStep.history), null);

// A new rewrite after undoing clears the redo stack…
const branched = distributeScript(h2, 'فرع جديد');
const branchHistory = pushMotionBulkHistory(redoStep.history, 'script', h2, branched);
assert.equal(branchHistory.future.length, 0);
assert.equal(branchHistory.past.length, 3);
// …and a rewrite starting somewhere the history never produced (manual
// edits in between) drops unreachable older steps instead of offering
// undo that cannot apply.
const stray = distributeScript(manualEdit, 'من مكان تاني');
const strayHistory = pushMotionBulkHistory(branchHistory, 'script', manualEdit, stray);
assert.equal(strayHistory.past.length, 1);
assert.equal(undoMotionBulkHistory(stray, strayHistory)?.scenes, manualEdit);

// The stack is capped, oldest steps falling off first.
let capped = emptyMotionBulkHistory;
let capScenes = h0;
for (let i = 0; i < MOTION_BULK_HISTORY_LIMIT + 5; i++) {
  const next = distributeScript(capScenes, `نسخة ${i}\nنسخة ${i} ب`);
  capped = pushMotionBulkHistory(capped, 'script', capScenes, next);
  capScenes = next;
}
assert.equal(capped.past.length, MOTION_BULK_HISTORY_LIMIT);
assert.equal(undoMotionBulkHistory(capScenes, capped)?.scenes[0].caption,
  `نسخة ${MOTION_BULK_HISTORY_LIMIT + 3}`);

// Two-step delete: first click arms, same scene again deletes,
// a different scene only moves the confirmation.
assert.deepEqual(nextSceneDeleteConfirm(null, 'a'),
  { armedId: 'a', shouldDelete: false }, 'first click only arms');
assert.deepEqual(nextSceneDeleteConfirm('a', 'a'),
  { armedId: null, shouldDelete: true }, 'second click on same scene deletes');
assert.deepEqual(nextSceneDeleteConfirm('a', 'b'),
  { armedId: 'b', shouldDelete: false }, 'other scene moves confirmation, deletes nothing');

console.log('motion-scenes.verify: ok');
