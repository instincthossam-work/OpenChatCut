import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  batchExportProgress,
  buildBatchExportQueue,
  retryableBatchPresetIds,
  type BatchExportItem,
} from './platformBatchExport';
import { createPlatformBatchSession } from './platformBatchSession';
import {
  BATCH_SUMMARY_MAX_PROJECTS,
  PLATFORM_BATCH_SUMMARY_KEY,
  loadPlatformBatchSummary,
  savePlatformBatchSummary,
  type PlatformBatchSummaryStorage,
} from './platformBatchSummary';
import { platformPresetById } from './platformPresets';

// The last batch's queue summary persists per project so closing the
// page/project no longer loses the finished summary or the
// retry-failed list. Pending/running items restore as cancelled (the
// page closed mid-batch: interrupted, retryable, never done). Load
// also returns savedAt (when the summary was last saved); entries
// saved before savedAt existed, and corrupt savedAt values, load with
// savedAt null (unknown) while the queue still restores.

// The key follows the cc.<feature>.v1 pattern (cc.batchSelection.v1);
// pinning it guards against silent drift.
assert.equal(PLATFORM_BATCH_SUMMARY_KEY, 'cc.batchSummary.v1');

function memoryStorage(initial: Record<string, string> = {}): PlatformBatchSummaryStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
  };
}

function item(overrides: Partial<BatchExportItem> & Pick<BatchExportItem, 'presetId'>): BatchExportItem {
  return {
    label: platformPresetById(overrides.presetId)?.label ?? overrides.presetId,
    fileBase: `v-${overrides.presetId}`,
    filename: `v-${overrides.presetId}.mp4`,
    status: 'done',
    percent: 100,
    error: null,
    ...overrides,
  };
}

// Nothing saved -> [] (no summary to restore). No/whitespace project
// id -> [] too, never a shared bucket.
assert.deepEqual(loadPlatformBatchSummary('proj-a', memoryStorage()),
  { queue: [], savedAt: null }, 'no saved summary -> empty, time unknown');
assert.deepEqual(loadPlatformBatchSummary(undefined, memoryStorage()),
  { queue: [], savedAt: null }, 'no project id -> empty, time unknown');
assert.deepEqual(loadPlatformBatchSummary('   ', memoryStorage()),
  { queue: [], savedAt: null }, 'whitespace project id -> empty, time unknown');

// Round-trip: done/failed/cancelled preserved with label re-derived
// from the preset, percent derived from status, error kept on failed.
// Only {presetId, fileBase, filename, status, error} is stored.
{
  const storage = memoryStorage();
  const queue = [
    item({ presetId: 'tiktok', status: 'done', label: 'bogus label', percent: 37 }),
    item({ presetId: 'youtube-shorts', status: 'failed', percent: 62, error: 'encoder exploded' }),
    item({ presetId: 'threads', status: 'cancelled', percent: 10 }),
  ];
  const saved = savePlatformBatchSummary(queue, 'proj-a', storage);
  assert.deepEqual(saved.map((entry) => entry.status), ['done', 'failed', 'cancelled'],
    'save returns the normalized queue with original statuses');
  assert.equal(saved[0].label, platformPresetById('tiktok')?.label,
    'label re-derived from preset, bogus label ignored');
  assert.equal(saved[0].percent, 100, 'done percent derived as 100');
  assert.equal(saved[1].percent, 0, 'failed percent derived as 0');
  const parsed = JSON.parse(storage.data.get(PLATFORM_BATCH_SUMMARY_KEY) as string);
  assert.deepEqual(parsed['proj-a'].items[0], {
    presetId: 'tiktok',
    fileBase: 'v-tiktok',
    filename: 'v-tiktok.mp4',
    status: 'done',
    error: null,
  }, 'stored item keeps only presetId/fileBase/filename/status/error');
  assert.equal(typeof parsed['proj-a'].updatedAt, 'number', 'entry carries a stamp');
  assert.equal(typeof parsed['proj-a'].savedAt, 'number', 'entry carries savedAt');
  const loadedSummary = loadPlatformBatchSummary('proj-a', storage);
  const loaded = loadedSummary.queue;
  assert.equal(loadedSummary.savedAt, parsed['proj-a'].savedAt,
    'savedAt round-trips through load');
  assert.deepEqual(loaded, saved, 'terminal queue round-trips unchanged');
  assert.equal(loaded[1].error, 'encoder exploded', 'failed error preserved');
  assert.equal(batchExportProgress(loaded).finished, true,
    'restored terminal queue reads as a finished summary');
  assert.deepEqual(retryableBatchPresetIds(loaded), ['youtube-shorts', 'threads'],
    'retry covers failed + cancelled, never done');
}

// CRITICAL restore semantics: save stores pending/running as-is (and
// returns them as-is), but load converts them to cancelled — the page
// closed mid-batch, so they were interrupted and are retryable via
// the existing retry list, never presented as done.
{
  const storage = memoryStorage();
  const queue = [
    item({ presetId: 'tiktok', status: 'done' }),
    item({ presetId: 'youtube-shorts', status: 'running', percent: 55 }),
    item({ presetId: 'threads', status: 'pending', percent: 0 }),
  ];
  const saved = savePlatformBatchSummary(queue, 'proj-a', storage);
  assert.deepEqual(saved.map((entry) => entry.status), ['done', 'running', 'pending'],
    'save returns pending/running as-is (conversion is load-only)');
  const parsed = JSON.parse(storage.data.get(PLATFORM_BATCH_SUMMARY_KEY) as string);
  assert.deepEqual(parsed['proj-a'].items.map((entry: { status: string }) => entry.status),
    ['done', 'running', 'pending'], 'pending/running stored as-is');
  const loaded = loadPlatformBatchSummary('proj-a', storage).queue;
  assert.deepEqual(loaded.map((entry) => entry.status), ['done', 'cancelled', 'cancelled'],
    'pending/running restore as cancelled, done stays done');
  assert.deepEqual(loaded.map((entry) => entry.percent), [100, 0, 0],
    'interrupted items restore at 0 percent');
  assert.equal(batchExportProgress(loaded).finished, true,
    'restored interrupted queue is a finished summary, not still running');
  assert.deepEqual(retryableBatchPresetIds(loaded), ['youtube-shorts', 'threads'],
    'interrupted items are retryable');
}

// Normalization drops garbage on save: unknown preset, duplicate
// presetId (first wins), bad status, missing/empty filename or
// fileBase, non-record items. Error is stripped for non-failed and
// capped at 500 chars for failed; names truncate at 300 chars.
{
  const storage = memoryStorage();
  const garbage = [
    item({ presetId: 'tiktok', status: 'done', error: 'should be stripped' }),
    item({ presetId: 'tiktok', status: 'failed', filename: 'dupe.mp4', error: 'dupe loses' }),
    { presetId: 'bogus', fileBase: 'v-bogus', filename: 'v-bogus.mp4', status: 'done', error: null },
    { presetId: 'threads', fileBase: 'v-threads', filename: 'v-threads.mp4', status: 'exploded', error: null },
    { presetId: 'kwai', fileBase: 'v-kwai', status: 'done', error: null },
    { presetId: 'likee', fileBase: '', filename: 'v-likee.mp4', status: 'done', error: null },
    { presetId: 'telegram', fileBase: 'v-telegram', filename: '   ', status: 'done', error: null },
    null,
    'tiktok',
    42,
    item({ presetId: 'youtube', status: 'failed', error: 'x'.repeat(600) }),
    item({
      presetId: 'linkedin',
      status: 'cancelled',
      error: 'cancelled keeps no error',
      fileBase: 'a'.repeat(400),
      filename: `${'b'.repeat(400)}.mp4`,
    }),
  ] as unknown as BatchExportItem[];
  const saved = savePlatformBatchSummary(garbage, 'proj-a', storage);
  assert.deepEqual(saved.map((entry) => entry.presetId), ['tiktok', 'youtube', 'linkedin'],
    'unknown/dupe/bad-status/missing-name/non-record items dropped');
  assert.equal(saved[0].status, 'done', 'duplicate presetId: first wins');
  assert.equal(saved[0].error, null, 'error stripped for done');
  assert.equal(saved[1].error?.length, 500, 'failed error capped at 500 chars');
  assert.equal(saved[2].error, null, 'error stripped for cancelled');
  assert.equal(saved[2].fileBase.length, 300, 'fileBase truncated to 300 chars');
  assert.equal(saved[2].filename.length, 300, 'filename truncated to 300 chars');
  assert.deepEqual(loadPlatformBatchSummary('proj-a', storage).queue, saved,
    'normalized queue round-trips');
}
// The same cleaning applies to untrusted stored JSON on load,
// including a non-string failed error reading as null.
{
  const raw = JSON.stringify({
    'proj-a': {
      items: [
        { presetId: 'tiktok', fileBase: 'v-tiktok', filename: 'v-tiktok.mp4', status: 'failed', error: 7, label: 'bogus', percent: 99 },
        { presetId: 'bogus', fileBase: 'x', filename: 'x.mp4', status: 'done', error: null },
        { presetId: 'tiktok', fileBase: 'dupe', filename: 'dupe.mp4', status: 'done', error: null },
      ],
      updatedAt: 1,
    },
  });
  const loaded = loadPlatformBatchSummary('proj-a', memoryStorage({ [PLATFORM_BATCH_SUMMARY_KEY]: raw })).queue;
  assert.equal(loaded.length, 1, 'stored garbage cleaned on load');
  assert.equal(loaded[0].status, 'failed', 'first stored duplicate wins');
  assert.equal(loaded[0].error, null, 'non-string failed error reads as null');
  assert.equal(loaded[0].label, platformPresetById('tiktok')?.label,
    'stored bogus label ignored, label re-derived');
  assert.equal(loaded[0].percent, 0, 'stored bogus percent ignored');
}

// Project isolation: one project's summary never leaks into another,
// and saving one project preserves the others.
{
  const storage = memoryStorage();
  savePlatformBatchSummary([item({ presetId: 'tiktok' })], 'proj-a', storage);
  savePlatformBatchSummary([item({ presetId: 'youtube', status: 'failed', error: 'nope' })], 'proj-b', storage);
  assert.deepEqual(loadPlatformBatchSummary('proj-a', storage).queue.map((entry) => entry.presetId),
    ['tiktok'], 'proj-a keeps its summary after proj-b saves');
  assert.deepEqual(loadPlatformBatchSummary('proj-b', storage).queue.map((entry) => entry.presetId),
    ['youtube'], 'proj-b has its own summary');
  assert.deepEqual(loadPlatformBatchSummary('proj-c', storage).queue, [],
    'untouched project has no summary');
  savePlatformBatchSummary([item({ presetId: 'threads' })], 'proj-a', storage);
  assert.deepEqual(loadPlatformBatchSummary('proj-b', storage).queue.map((entry) => entry.presetId),
    ['youtube'], 're-saving proj-a does not disturb proj-b');
}

// Saving an empty queue removes that project's entry (no summary to
// restore) and leaves other projects alone.
{
  const storage = memoryStorage();
  savePlatformBatchSummary([item({ presetId: 'tiktok' })], 'proj-a', storage);
  savePlatformBatchSummary([item({ presetId: 'youtube' })], 'proj-b', storage);
  assert.deepEqual(savePlatformBatchSummary([], 'proj-a', storage), [],
    'saving empty returns empty');
  assert.deepEqual(loadPlatformBatchSummary('proj-a', storage).queue, [],
    'empty-queue save removes the entry');
  const parsed = JSON.parse(storage.data.get(PLATFORM_BATCH_SUMMARY_KEY) as string);
  assert.equal('proj-a' in parsed, false, 'entry gone from the stored map');
  assert.deepEqual(loadPlatformBatchSummary('proj-b', storage).queue.map((entry) => entry.presetId),
    ['youtube'], 'other project survives the removal');
}

// Hostile project ids are ordinary keys, never prototype pollution.
{
  const storage = memoryStorage();
  savePlatformBatchSummary([item({ presetId: 'tiktok' })], '__proto__', storage);
  savePlatformBatchSummary([item({ presetId: 'youtube' })], 'constructor', storage);
  assert.deepEqual(loadPlatformBatchSummary('__proto__', storage).queue.map((entry) => entry.presetId),
    ['tiktok'], "'__proto__' project id round-trips");
  assert.deepEqual(loadPlatformBatchSummary('constructor', storage).queue.map((entry) => entry.presetId),
    ['youtube'], "'constructor' project id round-trips");
  assert.equal(({} as Record<string, unknown>).items, undefined,
    'Object.prototype not polluted');
}

// Corrupt storage: unparseable / wrong-shape roots and unreadable
// entries read as [] (no summary), never throw.
for (const [label, raw] of [
  ['broken JSON', '{not json'],
  ['JSON string root', '"tiktok"'],
  ['JSON array root', '["tiktok"]'],
  ['JSON null root', 'null'],
  ['entry not an object', JSON.stringify({ 'proj-a': ['tiktok'] })],
  ['items not an array', JSON.stringify({ 'proj-a': { items: 'tiktok', updatedAt: 1 } })],
  ['items missing', JSON.stringify({ 'proj-a': { updatedAt: 1 } })],
  ['items all garbage', JSON.stringify({ 'proj-a': { items: [null, { presetId: 'bogus' }], updatedAt: 1 } })],
] as const) {
  assert.deepEqual(
    loadPlatformBatchSummary('proj-a', memoryStorage({ [PLATFORM_BATCH_SUMMARY_KEY]: raw })),
    { queue: [], savedAt: null },
    `${label} -> empty, time unknown`,
  );
}
// A corrupt entry does not take good projects down with it, and the
// next save rewrites a clean map keeping the good entries.
{
  const raw = JSON.stringify({
    'proj-a': {
      items: [{ presetId: 'tiktok', fileBase: 'v-tiktok', filename: 'v-tiktok.mp4', status: 'done', error: null }],
      updatedAt: 1,
    },
    'proj-b': 'garbage',
  });
  const storage = memoryStorage({ [PLATFORM_BATCH_SUMMARY_KEY]: raw });
  assert.deepEqual(loadPlatformBatchSummary('proj-a', storage).queue.map((entry) => entry.presetId),
    ['tiktok'], 'good entry survives a corrupt neighbour');
  savePlatformBatchSummary([item({ presetId: 'youtube' })], 'proj-c', storage);
  assert.deepEqual(loadPlatformBatchSummary('proj-a', storage).queue.map((entry) => entry.presetId),
    ['tiktok'], 'save preserves good entries');
  assert.deepEqual(loadPlatformBatchSummary('proj-b', storage).queue, [],
    'corrupt entry dropped on save');
}

// Pruning: the map keeps the most recently updated projects, and the
// entry just saved is always kept even against future stamps.
{
  const seeded: Record<string, unknown> = {};
  const storedItem = {
    presetId: 'tiktok', fileBase: 'v-tiktok', filename: 'v-tiktok.mp4', status: 'done', error: null,
  };
  for (let i = 0; i < BATCH_SUMMARY_MAX_PROJECTS + 10; i += 1) {
    seeded[`old-${i}`] = { items: [storedItem], updatedAt: i };
  }
  seeded['future'] = {
    items: [{ ...storedItem, presetId: 'youtube' }],
    updatedAt: Number.MAX_SAFE_INTEGER,
  };
  const storage = memoryStorage({
    [PLATFORM_BATCH_SUMMARY_KEY]: JSON.stringify(seeded),
  });
  savePlatformBatchSummary([item({ presetId: 'threads' })], 'proj-new', storage);
  const parsed = JSON.parse(storage.data.get(PLATFORM_BATCH_SUMMARY_KEY) as string);
  assert.equal(Object.keys(parsed).length, BATCH_SUMMARY_MAX_PROJECTS,
    'map pruned to the project cap');
  assert.deepEqual(loadPlatformBatchSummary('proj-new', storage).queue.map((entry) => entry.presetId),
    ['threads'], 'just-saved entry kept despite future stamps');
  assert.deepEqual(loadPlatformBatchSummary('future', storage).queue.map((entry) => entry.presetId),
    ['youtube'], 'newest other entry kept');
  assert.deepEqual(loadPlatformBatchSummary('old-0', storage).queue, [],
    'oldest entry pruned away');
}

// No project id: save is a no-op (no shared bucket to leak through),
// but still returns the normalized queue for the session.
{
  const storage = memoryStorage();
  const queue = [item({ presetId: 'tiktok' })];
  assert.deepEqual(savePlatformBatchSummary(queue, undefined, storage).map((entry) => entry.presetId),
    ['tiktok'], 'save without project returns normalized queue');
  assert.equal(storage.data.size, 0, 'save without project writes nothing');
  savePlatformBatchSummary(queue, '  ', storage);
  assert.equal(storage.data.size, 0, 'save with whitespace project writes nothing');
}

// Throwing storage (private mode, quota) never throws out of load/save.
const throwing: PlatformBatchSummaryStorage = {
  getItem: () => { throw new Error('denied'); },
  setItem: () => { throw new Error('denied'); },
};
assert.deepEqual(loadPlatformBatchSummary('proj-a', throwing),
  { queue: [], savedAt: null }, 'throwing getItem -> empty, time unknown');
assert.deepEqual(
  savePlatformBatchSummary([item({ presetId: 'tiktok' })], 'proj-a', throwing)
    .map((entry) => entry.presetId),
  ['tiktok'],
  'throwing setItem does not throw, queue still returned',
);
assert.deepEqual(savePlatformBatchSummary([], 'proj-a', throwing), [],
  'throwing storage empty-queue save does not throw');

// savedAt: stamped at every save (the dialog shows when the finished
// batch ran), unknown for entries saved before the field existed, and
// corrupt values read as unknown without losing the queue.
{
  const storage = memoryStorage();
  const before = Date.now();
  savePlatformBatchSummary([item({ presetId: 'tiktok' })], 'proj-a', storage);
  const after = Date.now();
  const { savedAt } = loadPlatformBatchSummary('proj-a', storage);
  assert.ok(savedAt !== null && savedAt >= before && savedAt <= after,
    'save stamps savedAt with the save time');
  // A later save moves the stamp forward, never backward.
  savePlatformBatchSummary([item({ presetId: 'youtube' })], 'proj-a', storage);
  const restamped = loadPlatformBatchSummary('proj-a', storage).savedAt;
  assert.ok(restamped !== null && restamped >= (savedAt as number),
    're-save re-stamps savedAt');
  // Clearing (empty save) removes the time with the entry.
  savePlatformBatchSummary([], 'proj-a', storage);
  assert.deepEqual(loadPlatformBatchSummary('proj-a', storage),
    { queue: [], savedAt: null }, 'empty save clears the saved time too');
}
{
  // Legacy entry shape ({items, updatedAt}, no savedAt): queue still
  // restores, time unknown — never guessed from the prune stamp.
  const raw = JSON.stringify({
    'proj-a': {
      items: [{ presetId: 'tiktok', fileBase: 'v-tiktok', filename: 'v-tiktok.mp4', status: 'done', error: null }],
      updatedAt: 1_700_000_000_000,
    },
  });
  const loaded = loadPlatformBatchSummary('proj-a', memoryStorage({ [PLATFORM_BATCH_SUMMARY_KEY]: raw }));
  assert.deepEqual(loaded.queue.map((entry) => entry.presetId), ['tiktok'],
    'legacy entry without savedAt still loads its queue');
  assert.equal(loaded.savedAt, null, 'legacy entry savedAt is unknown');
}
for (const [label, badSavedAt] of [
  ['negative', -5],
  ['zero', 0],
  ['string', '1700000000000'],
  ['null', null],
  ['boolean', true],
  ['past Date range', 1e20],
] as const) {
  // NaN/Infinity cannot appear in stored JSON (they serialize to
  // null); the loader's finite check covers them regardless.
  const raw = JSON.stringify({
    'proj-a': {
      items: [{ presetId: 'tiktok', fileBase: 'v-tiktok', filename: 'v-tiktok.mp4', status: 'done', error: null }],
      updatedAt: 1,
      savedAt: badSavedAt,
    },
  });
  const loaded = loadPlatformBatchSummary('proj-a', memoryStorage({ [PLATFORM_BATCH_SUMMARY_KEY]: raw }));
  assert.deepEqual(loaded.queue.map((entry) => entry.presetId), ['tiktok'],
    `${label} savedAt does not lose the queue`);
  assert.equal(loaded.savedAt, null, `${label} savedAt reads as unknown`);
}

// Session wiring: a restored queue seeds the session as a finished
// summary without firing onQueueChange; percent-only updates do not
// persist, status changes and tryStart do.
{
  const storage = memoryStorage();
  savePlatformBatchSummary([
    item({ presetId: 'tiktok', status: 'done' }),
    item({ presetId: 'youtube-shorts', status: 'running', percent: 40 }),
  ], 'proj-a', storage);
  const restoredSummary = loadPlatformBatchSummary('proj-a', storage);
  const restored = restoredSummary.queue;
  const persisted: string[][] = [];
  const session = createPlatformBatchSession({
    initialQueue: restored,
    initialSavedAt: restoredSummary.savedAt,
    onQueueChange: (queue) => {
      persisted.push(queue.map((entry) => `${entry.presetId}:${entry.status}`));
      savePlatformBatchSummary(queue, 'proj-a', storage);
    },
  });
  assert.equal(session.getSnapshot().running, false, 'restored session is not running');
  assert.equal(session.getSnapshot().savedAt, restoredSummary.savedAt,
    'restored session carries the saved time');
  assert.deepEqual(session.getSnapshot().queue.map((entry) => entry.status),
    ['done', 'cancelled'], 'restored queue is the initial snapshot');
  assert.equal(persisted.length, 0, 'initial queue does not trigger onQueueChange');

  // Percent-only tick: same statuses/errors -> no persistence spam.
  session.update(restored.map((entry) => ({ ...entry, percent: 99 })));
  assert.equal(persisted.length, 0, 'percent-only update does not call onQueueChange');

  // Status change persists exactly once with the new queue.
  const retried = restored.map((entry) => (
    entry.presetId === 'youtube-shorts'
      ? { ...entry, status: 'pending' as const, percent: 0 }
      : entry
  ));
  session.update(retried);
  assert.equal(persisted.length, 1, 'status change calls onQueueChange');
  assert.deepEqual(persisted[0], ['tiktok:done', 'youtube-shorts:pending'],
    'persisted queue carries the new statuses');

  // tryStart persists the new batch; a refused double-start and a
  // finish with an unchanged queue do not.
  const fresh = buildBatchExportQueue('v', ['threads']);
  assert.equal(session.tryStart(fresh), true, 'start after restore accepted');
  assert.equal(persisted.length, 2, 'tryStart calls onQueueChange');
  assert.deepEqual(persisted[1], ['threads:pending'], 'tryStart persists the new queue');
  assert.equal(session.tryStart(buildBatchExportQueue('v', ['kwai'])), false,
    'double-start still refused');
  assert.equal(persisted.length, 2, 'refused start does not call onQueueChange');
  session.finish();
  assert.equal(persisted.length, 2, 'finish with unchanged queue does not re-persist');
  assert.deepEqual(loadPlatformBatchSummary('proj-a', storage).queue.map((entry) => entry.status),
    ['cancelled'], 'persisted pending queue restores as cancelled after close');

  // Clearing the finished summary persists an empty queue, which removes
  // the project's stored entry so nothing is restored on next open.
  assert.equal(session.clearSummary(), true, 'clear after finish accepted');
  assert.equal(persisted.length, 3, 'clear calls onQueueChange');
  assert.deepEqual(persisted[2], [], 'clear persists an empty queue');
  assert.deepEqual(loadPlatformBatchSummary('proj-a', storage),
    { queue: [], savedAt: null },
    'cleared summary and its saved time are gone from storage');
  assert.equal(session.clearSummary(), false, 'second clear refused');
  assert.equal(persisted.length, 3, 'refused clear does not call onQueueChange');
}

// Wiring guard: the workspace seeds the batch session from the saved
// summary and persists on queue change, keyed by project; the raw key
// literal lives in the module only.
const workspace = readFileSync(new URL('../editor/useEditorWorkspaceUi.ts', import.meta.url), 'utf8');
assert.match(workspace, /from '\.\.\/export\/platformBatchSummary'/,
  'workspace imports the batch-summary persistence module');
assert.ok(workspace.includes('loadPlatformBatchSummary(input.projectId)'),
  'workspace seeds the session from the saved summary for this project');
assert.ok(workspace.includes('savePlatformBatchSummary(q, input.projectId)'),
  'workspace persists queue changes keyed by project');
assert.ok(workspace.includes('initialQueue: restored.queue'),
  'restored summary is the session initial queue');
assert.ok(workspace.includes('initialSavedAt: restored.savedAt'),
  'restored saved time seeds the session');
assert.match(workspace, /\[input\.projectId\]/,
  'session is keyed by project id');
assert.doesNotMatch(workspace, /cc\.batchSummary\.v1/,
  'workspace does not hard-code the storage key');

console.log(`platformBatchSummary.verify OK (round-trip incl. savedAt, pending/running->cancelled retryable, normalize drops, isolation, hostile id, corrupt, empty-save removes, prune ${BATCH_SUMMARY_MAX_PROJECTS}, throwing storage, session wiring, clear removes stored summary+time, savedAt legacy/corrupt)`);
