import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLATFORM_PRESETS } from './platformPresets';
import {
  BATCH_SELECTION_MAX_PROJECTS,
  PLATFORM_BATCH_SELECTION_KEY,
  loadPlatformBatchSelection,
  savePlatformBatchSelection,
  type PlatformBatchSelectionStorage,
} from './platformBatchSelection';

// The key follows the cc.<feature>.v1 pattern (cc.publishMeta.v3,
// cc.safeZonePlatform.v1); pinning it guards against silent drift.
assert.equal(PLATFORM_BATCH_SELECTION_KEY, 'cc.batchSelection.v1');

function memoryStorage(initial: Record<string, string> = {}): PlatformBatchSelectionStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
  };
}

// Nothing saved -> null, so the caller seeds from the single preset.
// This is NOT the same as a saved empty selection (below).
assert.equal(loadPlatformBatchSelection('proj-a', memoryStorage()), null,
  'no saved selection -> null (caller seeds)');
assert.equal(loadPlatformBatchSelection(undefined, memoryStorage()), null,
  'no project id -> null');
assert.equal(loadPlatformBatchSelection('   ', memoryStorage()), null,
  'whitespace project id -> null');

// Saved empty stays empty: the user unticked everything on purpose and
// reopening the dialog must not re-seed the single preset over it.
{
  const storage = memoryStorage();
  assert.deepEqual(savePlatformBatchSelection([], 'proj-a', storage), [],
    'saving empty returns empty');
  assert.deepEqual(loadPlatformBatchSelection('proj-a', storage), [],
    'saved empty loads as [], not null');
}

// Round-trip: preset-list order, duplicates and unknown ids dropped on
// save; the stored JSON is a per-project map entry.
{
  const storage = memoryStorage();
  const saved = savePlatformBatchSelection(
    ['tiktok', 'youtube-shorts', 'tiktok', 'bogus', 'custom', 42, null],
    'proj-a',
    storage,
  );
  assert.deepEqual(saved, ['youtube-shorts', 'tiktok'],
    'save normalizes: dedupe + unknown dropped + preset order');
  assert.deepEqual(loadPlatformBatchSelection('proj-a', storage), ['youtube-shorts', 'tiktok'],
    'round-trip loads the normalized selection');
  const parsed = JSON.parse(storage.data.get(PLATFORM_BATCH_SELECTION_KEY) as string);
  assert.deepEqual(parsed['proj-a'].selected, ['youtube-shorts', 'tiktok'],
    'stored under the project id in the shared map');
  assert.equal(typeof parsed['proj-a'].updatedAt, 'number', 'entry carries a stamp');
}
// Every preset at once round-trips in list order however it was ticked.
{
  const storage = memoryStorage();
  savePlatformBatchSelection(PLATFORM_PRESETS.map((preset) => preset.id).reverse(), 'proj-a', storage);
  assert.deepEqual(
    loadPlatformBatchSelection('proj-a', storage),
    PLATFORM_PRESETS.map((preset) => preset.id),
    'full selection round-trips in preset order',
  );
}

// Project isolation: one project's ticks never leak into another, and
// saving one project preserves the others (including a saved empty).
{
  const storage = memoryStorage();
  savePlatformBatchSelection(['tiktok'], 'proj-a', storage);
  savePlatformBatchSelection([], 'proj-b', storage);
  assert.deepEqual(loadPlatformBatchSelection('proj-a', storage), ['tiktok'],
    'proj-a keeps its ticks after proj-b saves');
  assert.deepEqual(loadPlatformBatchSelection('proj-b', storage), [],
    'proj-b saved empty stays empty');
  assert.equal(loadPlatformBatchSelection('proj-c', storage), null,
    'untouched project still seeds (null)');
  savePlatformBatchSelection(['youtube'], 'proj-a', storage);
  assert.deepEqual(loadPlatformBatchSelection('proj-b', storage), [],
    're-saving proj-a does not disturb proj-b');
}

// Hostile project ids are ordinary keys, never prototype pollution.
{
  const storage = memoryStorage();
  savePlatformBatchSelection(['tiktok'], '__proto__', storage);
  savePlatformBatchSelection(['youtube'], 'constructor', storage);
  assert.deepEqual(loadPlatformBatchSelection('__proto__', storage), ['tiktok'],
    "'__proto__' project id round-trips");
  assert.deepEqual(loadPlatformBatchSelection('constructor', storage), ['youtube'],
    "'constructor' project id round-trips");
  assert.equal(({} as Record<string, unknown>).selected, undefined,
    'Object.prototype not polluted');
}

// Corrupt storage: unparseable / wrong-shape roots and unreadable
// entries read as null (seed as before); an understandable array is
// cleaned instead, even when cleaning leaves it empty.
for (const [label, raw] of [
  ['broken JSON', '{not json'],
  ['JSON string root', '"tiktok"'],
  ['JSON array root', '["tiktok"]'],
  ['JSON null root', 'null'],
  ['entry not an object', JSON.stringify({ 'proj-a': ['tiktok'] })],
  ['selected not an array', JSON.stringify({ 'proj-a': { selected: 'tiktok', updatedAt: 1 } })],
  ['selected missing', JSON.stringify({ 'proj-a': { updatedAt: 1 } })],
] as const) {
  assert.equal(
    loadPlatformBatchSelection('proj-a', memoryStorage({ [PLATFORM_BATCH_SELECTION_KEY]: raw })),
    null,
    `${label} -> null`,
  );
}
{
  const raw = JSON.stringify({
    'proj-a': { selected: ['tiktok', 'bogus', 'tiktok', 'youtube-shorts', 7], updatedAt: 1 },
    'proj-b': { selected: ['bogus', 'custom'], updatedAt: 2 },
  });
  const storage = memoryStorage({ [PLATFORM_BATCH_SELECTION_KEY]: raw });
  assert.deepEqual(loadPlatformBatchSelection('proj-a', storage), ['youtube-shorts', 'tiktok'],
    'stored array cleaned on load: dedupe + unknown dropped + preset order');
  assert.deepEqual(loadPlatformBatchSelection('proj-b', storage), [],
    'all-unknown stored array cleans to [] (saved, so no re-seed)');
}
// A corrupt entry does not take good projects down with it, and the
// next save rewrites a clean map keeping the good entries.
{
  const raw = JSON.stringify({
    'proj-a': { selected: ['tiktok'], updatedAt: 1 },
    'proj-b': 'garbage',
  });
  const storage = memoryStorage({ [PLATFORM_BATCH_SELECTION_KEY]: raw });
  assert.deepEqual(loadPlatformBatchSelection('proj-a', storage), ['tiktok'],
    'good entry survives a corrupt neighbour');
  savePlatformBatchSelection(['youtube'], 'proj-c', storage);
  assert.deepEqual(loadPlatformBatchSelection('proj-a', storage), ['tiktok'],
    'save preserves good entries');
  assert.equal(loadPlatformBatchSelection('proj-b', storage), null,
    'corrupt entry dropped on save');
}

// Pruning: the map keeps the most recently updated projects, and the
// entry just saved is always kept even against future stamps.
{
  const seeded: Record<string, unknown> = {};
  for (let i = 0; i < BATCH_SELECTION_MAX_PROJECTS + 10; i += 1) {
    seeded[`old-${i}`] = { selected: ['tiktok'], updatedAt: i };
  }
  seeded['future'] = { selected: ['youtube'], updatedAt: Number.MAX_SAFE_INTEGER };
  const storage = memoryStorage({
    [PLATFORM_BATCH_SELECTION_KEY]: JSON.stringify(seeded),
  });
  savePlatformBatchSelection(['threads'], 'proj-new', storage);
  const parsed = JSON.parse(storage.data.get(PLATFORM_BATCH_SELECTION_KEY) as string);
  assert.equal(Object.keys(parsed).length, BATCH_SELECTION_MAX_PROJECTS,
    'map pruned to the project cap');
  assert.deepEqual(loadPlatformBatchSelection('proj-new', storage), ['threads'],
    'just-saved entry kept despite future stamps');
  assert.deepEqual(loadPlatformBatchSelection('future', storage), ['youtube'],
    'newest other entry kept');
  assert.equal(loadPlatformBatchSelection('old-0', storage), null,
    'oldest entry pruned away');
}

// No project id: save is a no-op (no shared bucket to leak through),
// but still returns the normalized selection for the session.
{
  const storage = memoryStorage();
  assert.deepEqual(savePlatformBatchSelection(['tiktok', 'bogus'], undefined, storage), ['tiktok'],
    'save without project returns normalized selection');
  assert.equal(storage.data.size, 0, 'save without project writes nothing');
  assert.deepEqual(savePlatformBatchSelection(['tiktok'], '  ', storage), ['tiktok'],
    'save with whitespace project returns normalized selection');
  assert.equal(storage.data.size, 0, 'save with whitespace project writes nothing');
}

// Throwing storage (private mode, quota) never throws out of load/save;
// load falls back to null (seed) and save still returns the selection.
const throwing: PlatformBatchSelectionStorage = {
  getItem: () => { throw new Error('denied'); },
  setItem: () => { throw new Error('denied'); },
};
assert.equal(loadPlatformBatchSelection('proj-a', throwing), null,
  'throwing getItem -> null');
assert.deepEqual(savePlatformBatchSelection(['tiktok'], 'proj-a', throwing), ['tiktok'],
  'throwing setItem does not throw, selection still returned');

// Wiring guard: the dialog initializes from the saved selection (null
// seeds from the single preset, saved [] does not) and saves on every
// toggle; the raw key literal lives in the module only.
const dialog = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
assert.match(dialog, /from '\.\/platformBatchSelection'/,
  'dialog imports the batch-selection persistence module');
assert.ok(dialog.includes('loadPlatformBatchSelection(projectId)'),
  'dialog loads the saved selection for this project');
assert.match(dialog, /loadPlatformBatchSelection\(projectId\)\s*\?\?/,
  'null (nothing saved) falls through to the single-preset seed');
assert.ok(dialog.includes('savePlatformBatchSelection(next, projectId)'),
  'dialog saves on toggle, keyed by project');
assert.ok(dialog.includes('toggleBatchSelection(batchSelected, id)'),
  'toggle still goes through toggleBatchSelection');
assert.doesNotMatch(dialog, /cc\.batchSelection\.v1/,
  'dialog does not hard-code the storage key');

console.log(`platformBatchSelection.verify OK (null vs saved-empty, round-trip, isolation, corrupt, prune ${BATCH_SELECTION_MAX_PROJECTS}, throwing storage, wiring)`);
