import assert from 'node:assert/strict';
import { draftDownload, libraryDownload, srtDownload } from './motion-draft-downloads';
import {
  MOTION_DRAFT_FILE_MAX_BYTES, MOTION_DRAFT_LIBRARY_FILE_MAX_BYTES,
  clearMotionDraft, deleteNamedMotionDraft,
  emptyMotionDraft, exportMotionDraftFile, exportMotionDraftLibraryFile,
  loadMotionDraft,
  loadMotionDraftLibrary, mergeMotionDraftLibrary, motionDraftFileName,
  normalizeDraftName,
  parseMotionDraft, parseMotionDraftFile, parseMotionDraftLibrary,
  parseMotionDraftLibraryFile,
  saveMotionDraft, saveNamedMotionDraft, serializeMotionDraft,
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

// UI download descriptors retain the actual bytes, format, and filenames.
const singleDownload = draftDownload('شورتس المنتج', draft);
assert.equal(singleDownload.name, 'شورتس المنتج.json');
assert.equal(singleDownload.blob.type, 'application/json');
assert.deepEqual(parseMotionDraftFile(await singleDownload.blob.text()), { name: 'شورتس المنتج', draft });

const allDownload = libraryDownload(libImported ?? []);
assert.equal(allDownload.name, 'openchatcut-drafts.json');
assert.equal(allDownload.blob.type, 'application/json');
assert.deepEqual(parseMotionDraftLibraryFile(await allDownload.blob.text()), libImported);

const srt = srtDownload('شورتس المنتج', [
  { ...draft.scenes[0], caption: 'الأولى 2026 AI', seconds: 2 },
  { ...draft.scenes[1], caption: 'الثانية', seconds: 4 },
], 5);
assert.ok(srt);
assert.equal(srt.name, 'شورتس المنتج.srt');
assert.equal(srt.blob.type, 'text/plain;charset=utf-8');
const srtBytes = new Uint8Array(await srt.blob.arrayBuffer());
assert.deepEqual([...srtBytes.slice(0, 3)], [0xef, 0xbb, 0xbf]);
assert.equal(new TextDecoder().decode(srtBytes),
  '1\n00:00:00,000 --> 00:00:01,750\nالأولى 2026 AI\n\n2\n00:00:01,750 --> 00:00:05,500\nالثانية\n');
assert.equal(srtDownload('', [], 5), null);

console.log('motion-draft.verify: ok');
