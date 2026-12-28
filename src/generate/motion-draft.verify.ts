import assert from 'node:assert/strict';
import {
  MOTION_DRAFT_FILE_MAX_BYTES, MOTION_DRAFT_LIBRARY_FILE_MAX_BYTES,
  clearMotionDraft, deleteNamedMotionDraft, nextClearDraftConfirm, nextDraftDeleteConfirm,
  emptyMotionDraft, exportMotionDraftFile, exportMotionDraftLibraryFile,
  loadMotionDraft,
  loadMotionDraftLibrary, mergeMotionDraftLibrary, motionDraftFileName,
  normalizeDraftName,
  parseMotionDraft, parseMotionDraftFile, parseMotionDraftLibrary,
  parseMotionDraftLibraryFile,
  createMotionDraftLibraryUndo, createMotionDraftUndo,
  emptyMotionDraftHistory, emptyMotionDraftLibraryHistory,
  pushMotionDraftHistory, pushMotionDraftLibraryHistory,
  redoMotionDraft, redoMotionDraftHistory,
  redoMotionDraftLibrary, redoMotionDraftLibraryHistory,
  restoreMotionDraftLibrary,
  saveMotionDraft, saveNamedMotionDraft,
  serializeMotionDraft, undoMotionDraft, undoMotionDraftHistory,
  undoMotionDraftLibrary, undoMotionDraftLibraryHistory,
  type MotionDraft,
} from './motion-draft';

const draft: MotionDraft = {
  scenes: [
    { id: 'a', src: '/media/uploads/a.png', name: 'a.png', caption: 'المشهد الأول', motion: 'pan-left', seconds: 3.5 },
    { id: 'b', src: '/media/uploads/a.png', name: 'a.png', caption: 'نفس الصورة تاني', motion: '', seconds: '' },
  ],
  audioSrc: '/media/uploads/voice.wav',
  musicSrc: '/media/uploads/music.mp3',
  musicVolume: 20,
  voiceVolume: 130,
  musicDucking: true,
  voiceNormalize: true,
  voiceSpeed: 'fast',
  voiceClarity: 'strong',
  voiceTrimSilence: true,
  voiceCompression: 'strong',
  voiceDenoise: 'strong',
  voiceDeess: 'strong',
  voiceWarmth: 'strong',
  voiceBody: 'strong',
  voiceBrightness: 'strong',
  voiceSoftness: 'strong',
  voiceGate: 'strong',
  voiceReverb: 'strong',
  voicePitch: 'deep',
  voiceDelay: 'one',
  musicStart: 'skip15',
  musicSoftness: 'strong',
  musicBass: 'strong',
  musicMid: 'strong',
  musicBrightness: 'strong',
  musicWarmth: 'strong',
  musicPresence: 'strong',
  musicBody: 'strong',
  musicWidth: 'strong',
  musicFade: 'long',
  musicNormalize: true,
  musicCompression: 'strong',
  musicTempo: 'fastest',
  musicPitch: 'deep',
  musicReverb: 'strong',
  musicDelay: 'one',
  musicDuckingStrength: 'strong',
  audioFade: true,
  motion: 'zoom-out',
  ratio: '16:9',
  quality: 'high',
  seconds: 4,
  script: 'سطر أول\nسطر تاني',
  captionSize: 'large',
  captionPosition: 'top',
  captionBoxed: true,
  captionColor: 'orange',
  captionOutline: 'strong',
  captionShadow: 'strong',
  captionBoxOpacity: 'semi', captionLift: 'raised', captionWidth: 'narrow', captionAlign: 'right',
  transition: 'fadeblack',
  transitionSpeed: 'slow',
  logoSrc: '/media/uploads/logo.png',
  logoPosition: 'bottom-left',
  logoSize: 'large',
  logoOpacity: 60,
  clipFade: 'black',
  imageFit: 'blur',
  cropFocus: 'top',
  motionIntensity: 'strong',
  frameRate: 60,
  colorGrade: 'warm',
  vignette: 'strong',
  grain: 'light',
  progressBar: 'bottom',
  progressBarColor: 'yellow',
  frameBorder: 'orange',
  flipHorizontal: true,
  imageRotation: 90,
  imageTone: 'brighter',
  imageSharpness: 'strong',
  imageDenoise: 'strong',
  sceneCounter: true,
  brandText: '@premiumai.store',
  hookText: 'مش حساب هيتقفل',
  ctaText: 'تابعنا وابعتلنا واتساب',
};

// Round-trip keeps everything, including a repeated image as two scenes.
assert.deepEqual(parseMotionDraft(serializeMotionDraft(draft)), draft);
// 4:5 feed portrait survives draft sanitize like the other ratios.
assert.equal(parseMotionDraft(serializeMotionDraft({
  ...draft, ratio: '4:5',
}))?.ratio, '4:5');

// Vertical pans + static survive draft sanitize (general and per-scene).
for (const motion of ['pan-up', 'pan-down', 'static'] as const) {
  const restoredMotion = parseMotionDraft(serializeMotionDraft({
    ...draft, motion,
    scenes: [{ ...draft.scenes[0], motion }],
  }));
  assert.equal(restoredMotion?.motion, motion);
  assert.equal(restoredMotion?.scenes[0].motion, motion);
}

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
  musicVolume: 500, voiceVolume: 999, motion: 'spin', ratio: '4:3', quality: '4k', seconds: -3, script: 'ن'.repeat(9000),
  captionSize: 'huge', captionPosition: 'sideways', captionBoxed: 'yes',
  captionColor: 'pink', captionOutline: 'huge', captionShadow: 'huge', captionBoxOpacity: 'glass', captionLift: 'sky', captionWidth: 'huge', captionAlign: 'diagonal', transition: 'spin', transitionSpeed: 'warp', musicDucking: 'yes', voiceNormalize: 'yes', voiceSpeed: 'warp', voiceClarity: 'studio', voiceTrimSilence: 'yes', voiceCompression: 'studio', voiceDenoise: 'studio', voiceDeess: 'studio', voiceWarmth: 'studio', voiceBody: 'full', voiceBrightness: 'sparkly', voiceSoftness: 'muffled', voiceGate: 'studio', voiceReverb: 'studio', voicePitch: 'chipmunk', voiceDelay: 'later', musicStart: 'chorus', musicSoftness: 'muffled', musicBass: 'boomy', musicMid: 'scooped', musicBrightness: 'sparkly', musicWarmth: 'boomy', musicPresence: 'forward', musicBody: 'full', musicWidth: 'wide', musicFade: 'slow', musicNormalize: 'yes', musicCompression: 'squashed', musicTempo: 'warp', musicPitch: 'chipmunk', musicReverb: 'cathedral', musicDelay: 'later', musicDuckingStrength: 'crushed', audioFade: 'yes',
  logoSrc: 'https://evil.example/logo.png', logoPosition: 'center',
  logoSize: 'huge', logoOpacity: 500, clipFade: 'pink', imageFit: 'stretch', cropFocus: 'diagonal',
  motionIntensity: 'warp', frameRate: 25, colorGrade: 'sepia', vignette: 'cinema', grain: 'retro', progressBar: 'side', progressBarColor: 'pink', frameBorder: 'gold', flipHorizontal: 'yes', imageRotation: 45, imageTone: 'neon', imageSharpness: 'crisp', imageDenoise: 'clean', sceneCounter: 'yes', brandText: '  ' + 'ب'.repeat(90) + '\nسطر', hookText: '  ' + 'ه'.repeat(120) + '\nسطر', ctaText: '  ' + 'ت'.repeat(120) + '\nسطر',
}));
assert.ok(hostile);
assert.equal(hostile.scenes.length, 12, 'scene cap');
assert.equal(hostile.scenes[0].caption.length, 280, 'caption cap');
assert.equal(hostile.scenes[0].motion, '', 'unknown motion inherits');
assert.equal(hostile.scenes[0].seconds, 30, 'scene seconds clamped');
assert.equal(hostile.audioSrc, '', 'path traversal rejected');
assert.equal(hostile.musicSrc, '', 'remote music rejected');
assert.equal(hostile.musicVolume, 100);
assert.equal(hostile.voiceVolume, 150, 'voice volume clamped to 150');
assert.equal(hostile.musicDucking, false, 'non-boolean ducking flag falls back');
assert.equal(hostile.voiceNormalize, false, 'non-boolean normalize flag falls back');
assert.equal(hostile.voiceSpeed, 'normal', 'unknown voice speed falls back');
assert.equal(hostile.voiceClarity, 'off', 'unknown voice clarity falls back');
assert.equal(hostile.voiceTrimSilence, false, 'non-boolean trim flag falls back');
assert.equal(hostile.voiceCompression, 'off', 'unknown voice compression falls back');
assert.equal(hostile.voiceDenoise, 'off', 'unknown voice denoise falls back');
assert.equal(hostile.voiceDeess, 'off', 'unknown voice de-ess falls back');
assert.equal(hostile.voiceWarmth, 'off', 'unknown voice warmth falls back');
assert.equal(hostile.voiceBody, 'off', 'unknown voice body falls back');
assert.equal(hostile.voiceBrightness, 'off', 'unknown voice brightness falls back');
assert.equal(hostile.voiceSoftness, 'off', 'unknown voice softness falls back');
assert.equal(hostile.voiceGate, 'off', 'unknown voice gate falls back');
assert.equal(hostile.voiceReverb, 'off', 'unknown voice reverb falls back');
assert.equal(hostile.voicePitch, 'off', 'unknown voice pitch falls back');
assert.equal(hostile.voiceDelay, 'none', 'unknown voice delay falls back');
assert.equal(hostile.musicStart, 'start', 'unknown music start falls back');
assert.equal(hostile.musicSoftness, 'off', 'unknown music softness falls back');
assert.equal(hostile.musicBass, 'off', 'unknown music bass falls back');
assert.equal(hostile.musicMid, 'off', 'unknown music mid falls back');
assert.equal(hostile.musicBrightness, 'off', 'unknown music brightness falls back');
assert.equal(hostile.musicWarmth, 'off', 'unknown music warmth falls back');
assert.equal(hostile.musicPresence, 'off', 'unknown music presence falls back');
assert.equal(hostile.musicBody, 'off', 'unknown music body falls back');
assert.equal(hostile.musicWidth, 'off', 'unknown music width falls back');
assert.equal(hostile.musicFade, 'normal', 'unknown music fade falls back');
assert.equal(hostile.musicNormalize, false, 'non-boolean music normalize flag falls back');
assert.equal(hostile.musicCompression, 'off', 'unknown music compression falls back');
assert.equal(hostile.musicTempo, 'normal', 'unknown music tempo falls back');
assert.equal(hostile.musicPitch, 'off', 'unknown music pitch falls back');
assert.equal(hostile.musicReverb, 'off', 'unknown music reverb falls back');
assert.equal(hostile.musicDelay, 'none', 'unknown music delay falls back');
assert.equal(hostile.musicDuckingStrength, 'normal', 'unknown ducking strength falls back');
assert.equal(hostile.audioFade, false, 'non-boolean audio fade flag falls back');
assert.equal(hostile.motion, 'zoom-in');
assert.equal(hostile.ratio, '9:16');
assert.equal(hostile.quality, 'standard', 'unknown quality falls back');
assert.equal(hostile.seconds, 1);
assert.equal(hostile.script.length, 8000);
assert.equal(hostile.captionSize, 'medium', 'unknown caption size falls back');
assert.equal(hostile.captionPosition, 'bottom', 'unknown caption position falls back');
assert.equal(hostile.captionBoxed, false, 'non-boolean boxed flag falls back');
assert.equal(hostile.captionColor, 'white', 'unknown caption color falls back');
assert.equal(hostile.captionOutline, 'normal', 'unknown caption outline falls back');
assert.equal(hostile.captionShadow, 'none', 'unknown caption shadow falls back');
assert.equal(hostile.captionBoxOpacity, 'solid', 'unknown caption box opacity falls back');
assert.equal(hostile.captionLift, 'normal', 'unknown caption lift falls back');
assert.equal(hostile.captionWidth, 'normal', 'unknown caption width falls back');
assert.equal(hostile.captionAlign, 'center', 'unknown caption alignment falls back');
assert.equal(hostile.transition, 'fade', 'unknown transition falls back');
assert.equal(hostile.transitionSpeed, 'normal', 'unknown transition speed falls back');
assert.equal(hostile.logoSrc, '', 'remote logo rejected');
assert.equal(hostile.logoPosition, 'top-right', 'unknown logo position falls back');
assert.equal(hostile.logoSize, 'medium', 'unknown logo size falls back');
assert.equal(hostile.logoOpacity, 100, 'logo opacity clamped');
assert.equal(hostile.clipFade, 'none', 'unknown clip fade falls back');
assert.equal(hostile.imageFit, 'crop', 'unknown image fit falls back');
assert.equal(hostile.cropFocus, 'center', 'unknown crop focus falls back');
assert.equal(hostile.motionIntensity, 'normal', 'unknown motion intensity falls back');
assert.equal(hostile.frameRate, 30, 'unknown frame rate falls back');
assert.equal(hostile.colorGrade, 'none', 'unknown color grade falls back');
assert.equal(hostile.vignette, 'none', 'unknown vignette falls back');
assert.equal(hostile.grain, 'none', 'unknown grain falls back');
assert.equal(hostile.progressBar, 'none', 'unknown progress bar falls back');
assert.equal(hostile.progressBarColor, 'orange', 'unknown progress bar color falls back');
assert.equal(hostile.frameBorder, 'none', 'unknown frame border falls back');
assert.equal(hostile.flipHorizontal, false, 'non-boolean flip flag falls back');
assert.equal(hostile.imageRotation, 0, 'unknown rotation falls back');
assert.equal(hostile.imageTone, 'none', 'unknown image tone falls back');
assert.equal(hostile.imageSharpness, 'none', 'unknown image sharpness falls back');
assert.equal(hostile.imageDenoise, 'none', 'unknown image denoise falls back');
assert.equal(hostile.sceneCounter, false, 'non-boolean scene counter flag falls back');
assert.equal(hostile.brandText.length, 60, 'brand text capped at 60');
assert.ok(!hostile.brandText.includes('\n'), 'brand text single line');
assert.equal(hostile.hookText.length, 80, 'hook text capped at 80');
assert.ok(!hostile.hookText.includes('\n'), 'hook text single line');
assert.equal(hostile.ctaText.length, 80, 'CTA text capped at 80');
assert.ok(!hostile.ctaText.includes('\n'), 'CTA text single line');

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

// Named drafts: save several, reopen any, same name replaces and leads.
assert.deepEqual(loadMotionDraftLibrary(storage), []);
assert.equal(saveNamedMotionDraft('   ', draft, storage), null, 'blank name rejected');
assert.equal(normalizeDraftName('  شورتس   المنتج  '), 'شورتس المنتج');
let library = saveNamedMotionDraft('شورتس المنتج', draft, storage, 1000);
assert.equal(library?.length, 1);
assert.deepEqual(loadMotionDraftLibrary(storage)[0].draft, draft);
const other: MotionDraft = { ...draft, script: 'سكريبت تاني', scenes: [draft.scenes[0]] };
library = saveNamedMotionDraft('إعلان تاني', other, storage, 2000);
assert.deepEqual(library?.map((e) => e.name), ['إعلان تاني', 'شورتس المنتج'], 'newest first');
library = saveNamedMotionDraft('شورتس المنتج', other, storage, 3000);
assert.equal(library?.length, 2, 'same name replaces, no duplicate');
assert.equal(library?.[0].name, 'شورتس المنتج', 'replaced draft moves to front');
assert.equal(library?.[0].savedAt, 3000);
assert.deepEqual(library?.[0].draft, other);

// Blob srcs are stripped from named drafts too, exactly like the autosave.
library = saveNamedMotionDraft('مؤقت', withBlob, storage, 4000);
assert.equal(library?.[0].draft.scenes.length, 2);
assert.equal(library?.[0].draft.audioSrc, '');

// Delete removes only that draft; deleting a missing name is a no-op.
library = deleteNamedMotionDraft('إعلان تاني', storage);
assert.deepEqual(library.map((e) => e.name), ['مؤقت', 'شورتس المنتج']);
assert.equal(deleteNamedMotionDraft('مش موجود', storage).length, 2);

// Library cap: the 21st save drops the oldest draft.
for (let i = 0; i < 25; i += 1) saveNamedMotionDraft(`مسودة ${i}`, draft, storage, 5000 + i);
library = loadMotionDraftLibrary(storage);
assert.equal(library.length, 20, 'library cap');
assert.equal(library[0].name, 'مسودة 24');
assert.ok(!library.some((e) => e.name === 'مؤقت'), 'oldest dropped');

// Corrupt library data degrades to empty / drops bad entries only.
assert.deepEqual(parseMotionDraftLibrary(null), []);
assert.deepEqual(parseMotionDraftLibrary('{nope'), []);
assert.deepEqual(parseMotionDraftLibrary('[]'), []);
assert.deepEqual(parseMotionDraftLibrary('{"drafts":"x"}'), []);
const mixed = parseMotionDraftLibrary(JSON.stringify({
  version: 1,
  drafts: [
    { name: 'سليمة', savedAt: 5, draft: JSON.parse(serializeMotionDraft(draft)) },
    { name: '', savedAt: 5, draft: JSON.parse(serializeMotionDraft(draft)) },
    { name: 'سليمة', savedAt: 6, draft: JSON.parse(serializeMotionDraft(other)) },
    { name: 'بايظة', savedAt: 'امبارح', draft: { version: 9 } },
    'مش كائن',
  ],
}));
assert.equal(mixed.length, 1, 'bad/duplicate entries dropped');
assert.equal(mixed[0].name, 'سليمة');
assert.deepEqual(mixed[0].draft, draft, 'first occurrence wins');
assert.deepEqual(loadMotionDraftLibrary(undefined), []);

// Draft file export/import: round-trip keeps name + draft, blob srcs stripped.
const exported = exportMotionDraftFile('  شورتس   المنتج ', withBlob, 12345);
const imported = parseMotionDraftFile(exported);
assert.equal(imported?.name, 'شورتس المنتج');
assert.equal(imported?.draft.scenes.length, 2, 'blob scene not exported');
assert.equal(imported?.draft.audioSrc, '', 'blob audio not exported');
assert.deepEqual(
  parseMotionDraftFile(exportMotionDraftFile('', draft, 1))?.draft, draft,
  'unnamed export round-trips',
);
// A bare stored draft (autosave shape) imports unnamed.
assert.deepEqual(
  parseMotionDraftFile(serializeMotionDraft(draft)),
  { name: '', draft },
);
// Foreign/corrupt/oversized files are rejected whole, never half-applied.
assert.equal(parseMotionDraftFile(null), null);
assert.equal(parseMotionDraftFile('{nope'), null);
assert.equal(parseMotionDraftFile('[]'), null);
assert.equal(parseMotionDraftFile('{"kind":"other","version":1,"draft":{}}'), null);
assert.equal(parseMotionDraftFile(JSON.stringify({
  kind: 'openchatcut.motion-draft', version: 2, name: 'x',
  draft: JSON.parse(serializeMotionDraft(draft)),
})), null, 'future version rejected');
assert.equal(parseMotionDraftFile(JSON.stringify({
  kind: 'openchatcut.motion-draft', version: 1, name: 'x', draft: { version: 9 },
})), null, 'corrupt inner draft rejected');
assert.equal(
  parseMotionDraftFile(' '.repeat(MOTION_DRAFT_FILE_MAX_BYTES + 1)), null,
  'oversized file rejected',
);
// Hostile imported values get the same sanitization as storage.
const hostileFile = parseMotionDraftFile(JSON.stringify({
  kind: 'openchatcut.motion-draft', version: 1, name: 'ن'.repeat(100),
  draft: {
    version: 1,
    scenes: [{ id: 's', src: 'https://evil.example/x.png', name: 'x', caption: 'c', motion: 'spin', seconds: 999 }],
    audioSrc: '/media/../secret', musicVolume: 500, motion: 'spin', ratio: '4:3', seconds: -3,
  },
}));
assert.ok(hostileFile);
assert.equal(hostileFile.name.length, 60, 'imported name capped');
assert.equal(hostileFile.draft.scenes.length, 0, 'remote scene src rejected');
assert.equal(hostileFile.draft.audioSrc, '', 'traversal audio rejected');
assert.equal(hostileFile.draft.musicVolume, 100);
assert.equal(hostileFile.draft.motion, 'zoom-in');
assert.equal(hostileFile.draft.ratio, '9:16');
// Download filename: Arabic kept, path separators/control chars stripped.
assert.equal(motionDraftFileName('شورتس المنتج'), 'شورتس المنتج.json');
assert.equal(motionDraftFileName('../../etc/passwd'), 'etc passwd.json');
assert.equal(motionDraftFileName('a/b\\c:d'), 'a b c d.json');
assert.equal(motionDraftFileName('   '), 'openchatcut-draft.json');
assert.equal(motionDraftFileName('...'), 'openchatcut-draft.json');


// Whole-library file: round-trip, rejection, and merge semantics.
const libFile = exportMotionDraftLibraryFile([
  { name: 'شورتس المنتج', savedAt: 111, draft },
  { name: 'شورتس تاني', savedAt: 222, draft: withBlob },
], 999);
const libImported = parseMotionDraftLibraryFile(libFile);
assert.equal(libImported?.length, 2);
assert.equal(libImported?.[0].name, 'شورتس المنتج');
assert.deepEqual(libImported?.[0].draft, draft);
assert.equal(libImported?.[1].draft.scenes.length, 2, 'blob scene not exported');
assert.equal(parseMotionDraftLibraryFile(null), null);
assert.equal(parseMotionDraftLibraryFile('{nope'), null);
assert.equal(parseMotionDraftLibraryFile(exportMotionDraftFile('x', draft, 1)), null,
  'single-draft file is not a library file');
assert.equal(parseMotionDraftLibraryFile(JSON.stringify({
  kind: 'openchatcut.motion-draft-library', version: 2, drafts: [],
})), null, 'future version rejected');
assert.equal(parseMotionDraftLibraryFile(JSON.stringify({
  kind: 'openchatcut.motion-draft-library', version: 1, drafts: [],
})), null, 'empty library rejected');
assert.equal(parseMotionDraftLibraryFile(
  ' '.repeat(MOTION_DRAFT_LIBRARY_FILE_MAX_BYTES + 1)), null, 'oversized rejected');
// Merge: imported replaces same-named local, other local drafts kept.
const mergeMem = new Map<string, string>();
const mergeStorage = {
  getItem: (k: string) => mergeMem.get(k) ?? null,
  setItem: (k: string, v: string) => { mergeMem.set(k, v); },
  removeItem: (k: string) => { mergeMem.delete(k); },
};
saveNamedMotionDraft('شورتس المنتج', { ...draft, script: 'قديم' }, mergeStorage, 1);
saveNamedMotionDraft('محلية بس', draft, mergeStorage, 2);
const merged = mergeMotionDraftLibrary(libImported ?? [], mergeStorage);
assert.equal(merged.importedCount, 2);
assert.deepEqual(merged.library.map((e) => e.name),
  ['شورتس المنتج', 'شورتس تاني', 'محلية بس']);
assert.equal(merged.library[0].draft.script, draft.script, 'imported wins clash');
assert.deepEqual(loadMotionDraftLibrary(mergeStorage), merged.library, 'merge persisted');


// Whole-draft undo: clear/open/import restore, manual edit disables,
// no-op replacement creates no undo.
const cleared = createMotionDraftUndo('clear', draft, emptyMotionDraft());
assert.ok(cleared);
assert.deepEqual(undoMotionDraft(emptyMotionDraft(), cleared), draft);
assert.deepEqual(redoMotionDraft(draft, cleared), emptyMotionDraft());
assert.equal(undoMotionDraft({ ...emptyMotionDraft(), script: 'تعديل يدوي' }, cleared), null,
  'manual edit after clear disables undo');
assert.equal(redoMotionDraft({ ...draft, script: 'تعديل يدوي' }, cleared), null,
  'manual edit after undo disables redo');
assert.equal(createMotionDraftUndo('open', draft, { ...draft }), null,
  'opening an identical draft is a no-op');
assert.equal(undoMotionDraft(draft, null), null);
assert.equal(redoMotionDraft(draft, null), null);
const importedUndo = createMotionDraftUndo('import', emptyMotionDraft(), draft);
assert.deepEqual(undoMotionDraft(draft, importedUndo), emptyMotionDraft());


// Library undo: delete/save/import restore, later change disables,
// no-op change creates no undo, restore persists sanitized.
const libMem = new Map<string, string>();
const libStorage = {
  getItem: (k: string) => libMem.get(k) ?? null,
  setItem: (k: string, v: string) => { libMem.set(k, v); },
  removeItem: (k: string) => { libMem.delete(k); },
};
saveNamedMotionDraft('أولى', draft, libStorage, 1);
const libBefore = saveNamedMotionDraft('تانية', draft, libStorage, 2) ?? [];
const libAfterDelete = deleteNamedMotionDraft('أولى', libStorage);
const deleteUndo = createMotionDraftLibraryUndo('delete', 'أولى', libBefore, libAfterDelete);
assert.ok(deleteUndo);
assert.deepEqual(undoMotionDraftLibrary(libAfterDelete, deleteUndo), libBefore);
assert.deepEqual(redoMotionDraftLibrary(libBefore, deleteUndo), libAfterDelete);
assert.equal(undoMotionDraftLibrary(libBefore, deleteUndo), null,
  'library changed since delete disables undo');
assert.equal(redoMotionDraftLibrary(libAfterDelete, deleteUndo), null,
  'library changed since undo disables redo');
assert.equal(createMotionDraftLibraryUndo('delete', 'مش موجودة', libBefore, libBefore), null,
  'deleting nothing is a no-op');
assert.equal(undoMotionDraftLibrary(libAfterDelete, null), null);
assert.equal(redoMotionDraftLibrary(libBefore, null), null);
// Restoring the pre-delete library persists it, sanitized like storage.
const restoredLib = restoreMotionDraftLibrary(libBefore, libStorage);
assert.deepEqual(restoredLib, libBefore);
assert.deepEqual(loadMotionDraftLibrary(libStorage), libBefore, 'restore persisted');
// Save-overwrite and library-import kinds carry their snapshots too.
const libOverwritten = saveNamedMotionDraft('أولى', { ...draft, script: 'جديد' }, libStorage, 3) ?? [];
const saveUndo = createMotionDraftLibraryUndo('save', 'أولى', libBefore, libOverwritten);
assert.deepEqual(undoMotionDraftLibrary(libOverwritten, saveUndo), libBefore);
const importUndo = createMotionDraftLibraryUndo('library-import', '', libBefore, libAfterDelete);
assert.deepEqual(undoMotionDraftLibrary(libAfterDelete, importUndo), libBefore);

// Multi-step draft history: clear -> open -> clear steps back one at a
// time with each step's kind, redo reapplies, a manual edit disables
// both, a new branch clears redo, a foreign start drops unreachable
// steps, a no-op keeps history, and the cap drops the oldest.
const draftB = { ...draft, script: 'مسودة تانية' };
let draftHistory = emptyMotionDraftHistory;
draftHistory = pushMotionDraftHistory(draftHistory, 'clear', draft, emptyMotionDraft());
draftHistory = pushMotionDraftHistory(draftHistory, 'open', emptyMotionDraft(), draftB);
draftHistory = pushMotionDraftHistory(draftHistory, 'clear', draftB, emptyMotionDraft());
assert.equal(draftHistory.past.length, 3);
assert.equal(pushMotionDraftHistory(draftHistory, 'open', emptyMotionDraft(), emptyMotionDraft()),
  draftHistory, 'no-op replacement keeps history');
let draftStep = undoMotionDraftHistory(emptyMotionDraft(), draftHistory);
assert.equal(draftStep?.kind, 'clear');
assert.deepEqual(draftStep?.draft, draftB);
draftHistory = draftStep!.history;
draftStep = undoMotionDraftHistory(draftB, draftHistory);
assert.equal(draftStep?.kind, 'open');
assert.deepEqual(draftStep?.draft, emptyMotionDraft());
draftHistory = draftStep!.history;
assert.equal(undoMotionDraftHistory({ ...emptyMotionDraft(), script: 'يدوي' }, draftHistory), null,
  'manual edit disables draft-history undo');
draftStep = redoMotionDraftHistory(emptyMotionDraft(), draftHistory);
assert.equal(draftStep?.kind, 'open');
assert.deepEqual(draftStep?.draft, draftB);
draftHistory = draftStep!.history;
assert.equal(draftHistory.future.length, 1);
draftHistory = pushMotionDraftHistory(draftHistory, 'import', draftB, draft);
assert.equal(draftHistory.future.length, 0, 'new branch clears redo');
assert.equal(redoMotionDraftHistory(draft, draftHistory), null);
const foreignDraft = pushMotionDraftHistory(draftHistory, 'clear',
  { ...draft, script: 'تعديل يدوي بين العمليات' }, emptyMotionDraft());
assert.equal(foreignDraft.past.length, 1, 'foreign start drops unreachable steps');
let cappedDraft = emptyMotionDraftHistory;
for (let i = 0; i < 25; i += 1) {
  cappedDraft = pushMotionDraftHistory(cappedDraft, 'import',
    { ...draft, script: `s${i}` }, { ...draft, script: `s${i + 1}` });
}
assert.equal(cappedDraft.past.length, 20, 'draft history capped at 20');
assert.equal(cappedDraft.past[0].before.script, 's5', 'oldest steps drop first');

// Multi-step library history: delete -> delete steps back one at a
// time (names carried), redo reapplies, a later change disables both,
// a foreign start drops unreachable steps, a no-op keeps history.
const libOnlySecond = libAfterDelete; // only 'تانية' left
const libEmpty: typeof libBefore = [];
let libraryHistory = emptyMotionDraftLibraryHistory;
libraryHistory = pushMotionDraftLibraryHistory(
  libraryHistory, 'delete', 'أولى', libBefore, libOnlySecond);
libraryHistory = pushMotionDraftLibraryHistory(
  libraryHistory, 'delete', 'تانية', libOnlySecond, libEmpty);
assert.equal(libraryHistory.past.length, 2);
assert.equal(pushMotionDraftLibraryHistory(
  libraryHistory, 'delete', 'مش موجودة', libEmpty, libEmpty),
  libraryHistory, 'no-op library change keeps history');
let libraryStep = undoMotionDraftLibraryHistory(libEmpty, libraryHistory);
assert.equal(libraryStep?.name, 'تانية');
assert.deepEqual(libraryStep?.library, libOnlySecond);
libraryHistory = libraryStep!.history;
libraryStep = undoMotionDraftLibraryHistory(libOnlySecond, libraryHistory);
assert.equal(libraryStep?.name, 'أولى');
assert.deepEqual(libraryStep?.library, libBefore);
libraryHistory = libraryStep!.history;
assert.equal(undoMotionDraftLibraryHistory(libOnlySecond, libraryHistory), null,
  'library changed since undo disables further undo');
libraryStep = redoMotionDraftLibraryHistory(libBefore, libraryHistory);
assert.equal(libraryStep?.name, 'أولى');
assert.deepEqual(libraryStep?.library, libOnlySecond);
libraryHistory = libraryStep!.history;
const foreignLibrary = pushMotionDraftLibraryHistory(
  libraryHistory, 'save', 'جديدة', libBefore, libOnlySecond);
assert.equal(foreignLibrary.past.length, 1, 'foreign start drops unreachable library steps');
assert.equal(foreignLibrary.future.length, 0, 'new library branch clears redo');


// Two-step saved-draft deletion: first click arms, second deletes,
// clicking another draft moves the confirmation without deleting.
assert.deepEqual(nextDraftDeleteConfirm(null, 'أولى'),
  { armedName: 'أولى', shouldDelete: false }, 'first click only arms');
assert.deepEqual(nextDraftDeleteConfirm('أولى', 'أولى'),
  { armedName: null, shouldDelete: true }, 'second click deletes');
assert.deepEqual(nextDraftDeleteConfirm('أولى', 'تانية'),
  { armedName: 'تانية', shouldDelete: false }, 'other draft re-arms');

// Two-step draft clearing: first click arms, second clears.
assert.deepEqual(nextClearDraftConfirm(false),
  { armed: true, shouldClear: false }, 'first clear click only arms');
assert.deepEqual(nextClearDraftConfirm(true),
  { armed: false, shouldClear: true }, 'second clear click clears');

console.log('motion-draft.verify: ok');
