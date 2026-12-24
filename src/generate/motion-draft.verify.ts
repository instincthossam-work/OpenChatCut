import assert from 'node:assert/strict';
import {
  clearMotionDraft, emptyMotionDraft, loadMotionDraft, parseMotionDraft,
  saveMotionDraft, serializeMotionDraft, type MotionDraft,
} from './motion-draft';

const draft: MotionDraft = {
  scenes: [
    { id: 'a', src: '/media/uploads/a.png', name: 'a.png', caption: 'المشهد الأول', motion: 'pan-left', seconds: 3.5 },
    { id: 'b', src: '/media/uploads/a.png', name: 'a.png', caption: 'نفس الصورة تاني', motion: '', seconds: '' },
  ],
  audioSrc: '/media/uploads/voice.wav',
  musicSrc: '/media/uploads/music.mp3',
  musicVolume: 20,
  motion: 'zoom-out',
  ratio: '16:9',
  seconds: 4,
  script: 'سطر أول\nسطر تاني',
};

// Round-trip keeps everything, including a repeated image as two scenes.
assert.deepEqual(parseMotionDraft(serializeMotionDraft(draft)), draft);

// Transient blob:/data: srcs are never persisted (dead after reload).
const withBlob: MotionDraft = {
  ...draft,
  scenes: [...draft.scenes, { id: 'c', src: 'blob:https://x/1', name: 'tmp', caption: 'ضايع', motion: '', seconds: '' }],
  audioSrc: 'blob:https://x/2',
};
const restored = parseMotionDraft(serializeMotionDraft(withBlob));
assert.equal(restored?.scenes.length, 2, 'blob scene dropped');
assert.equal(restored?.audioSrc, '', 'blob audio dropped');

// Corrupt / foreign data yields null, never a half-valid draft.
assert.equal(parseMotionDraft(null), null);
assert.equal(parseMotionDraft(''), null);
assert.equal(parseMotionDraft('{nope'), null);
assert.equal(parseMotionDraft('{"version":2,"scenes":[]}'), null);
assert.equal(parseMotionDraft('[]'), null);

// Hostile values are clamped/sanitized, scene cap and caption cap hold.
const hostile = parseMotionDraft(JSON.stringify({
  version: 1,
  scenes: Array.from({ length: 20 }, (_, i) => ({
    id: `s${i}`, src: '/media/uploads/x.png', name: 'x',
    caption: 'ط'.repeat(500), motion: 'spin', seconds: 999,
  })),
  audioSrc: '/media/../secret', musicSrc: 'https://evil.example/m.mp3',
  musicVolume: 500, motion: 'spin', ratio: '4:3', seconds: -3, script: 'ن'.repeat(9000),
}));
assert.ok(hostile);
assert.equal(hostile.scenes.length, 12, 'scene cap');
assert.equal(hostile.scenes[0].caption.length, 280, 'caption cap');
assert.equal(hostile.scenes[0].motion, '', 'unknown motion inherits');
assert.equal(hostile.scenes[0].seconds, 30, 'scene seconds clamped');
assert.equal(hostile.audioSrc, '', 'path traversal rejected');
assert.equal(hostile.musicSrc, '', 'remote music rejected');
assert.equal(hostile.musicVolume, 100);
assert.equal(hostile.motion, 'zoom-in');
assert.equal(hostile.ratio, '9:16');
assert.equal(hostile.seconds, 1);
assert.equal(hostile.script.length, 8000);

// Duplicate scene ids collapse to the first occurrence.
const dup = parseMotionDraft(JSON.stringify({
  version: 1,
  scenes: [
    { id: 'same', src: '/media/uploads/a.png', name: 'a', caption: 'أول', motion: '', seconds: '' },
    { id: 'same', src: '/media/uploads/b.png', name: 'b', caption: 'تاني', motion: '', seconds: '' },
  ],
}));
assert.equal(dup?.scenes.length, 1);
assert.equal(dup?.scenes[0].caption, 'أول');

// Storage round-trip + clear; missing storage degrades to an empty draft.
const mem = new Map<string, string>();
const storage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, v); },
  removeItem: (k: string) => { mem.delete(k); },
};
assert.deepEqual(loadMotionDraft(storage), emptyMotionDraft());
saveMotionDraft(draft, storage);
assert.deepEqual(loadMotionDraft(storage), draft);
clearMotionDraft(storage);
assert.deepEqual(loadMotionDraft(storage), emptyMotionDraft());
assert.deepEqual(loadMotionDraft(undefined), emptyMotionDraft());

console.log('motion-draft.verify: ok');
