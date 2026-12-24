import assert from 'node:assert/strict';
import {
  addScene, distributeScript, duplicateScene, fitScenesToAudio, motionDraftTotal,
  moveScene, removeScene, updateScene, type MotionSceneDraft,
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
assert.equal(fitScenesToAudio(many, 121), null, 'past whole-clip limit');

console.log('motion-scenes.verify: ok');
