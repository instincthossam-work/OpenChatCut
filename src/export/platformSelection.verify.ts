import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLATFORM_PRESETS } from './platformPresets';
import {
  GENERIC_PLATFORM_SELECTION,
  PLATFORM_SELECTION_KEY,
  loadPlatformSelection,
  normalizePlatformSelection,
  savePlatformSelection,
  subscribePlatformSelection,
  type PlatformSelectionStorage,
} from './platformSelection';

// The key is pinned to the preview picker's original key: changing it would
// silently drop every existing user's saved platform choice.
assert.equal(PLATFORM_SELECTION_KEY, 'cc.safeZonePlatform.v1');
assert.equal(GENERIC_PLATFORM_SELECTION, 'generic');

function memoryStorage(initial: Record<string, string> = {}): PlatformSelectionStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
  };
}

// Round-trip: every preset id and generic survive save -> load, stored raw
// under the shared key (no JSON wrapper, matching what the preview wrote).
for (const preset of PLATFORM_PRESETS) {
  const storage = memoryStorage();
  savePlatformSelection(preset.id, storage);
  assert.equal(storage.data.get(PLATFORM_SELECTION_KEY), preset.id, `${preset.id} stored raw`);
  assert.equal(loadPlatformSelection(storage), preset.id, `${preset.id} round-trips`);
}
{
  const storage = memoryStorage();
  savePlatformSelection('generic', storage);
  assert.equal(loadPlatformSelection(storage), 'generic', 'generic round-trips');
  // A value written by the old preview-only picker still loads as-is.
  assert.equal(
    loadPlatformSelection(memoryStorage({ [PLATFORM_SELECTION_KEY]: 'tiktok' })),
    'tiktok',
    'pre-unification stored value still loads',
  );
}

// Unknown / missing / non-string values fall back to generic, never leak.
assert.equal(loadPlatformSelection(memoryStorage()), 'generic', 'missing -> generic');
assert.equal(
  loadPlatformSelection(memoryStorage({ [PLATFORM_SELECTION_KEY]: 'custom' })),
  'generic',
  "export dialog's 'custom' label value is not a stored selection",
);
assert.equal(
  loadPlatformSelection(memoryStorage({ [PLATFORM_SELECTION_KEY]: 'not-a-platform' })),
  'generic',
  'unknown stored id -> generic',
);
for (const raw of [undefined, null, '', 42, {}, ['tiktok']]) {
  assert.equal(normalizePlatformSelection(raw), 'generic', `normalize ${String(raw)} -> generic`);
}
assert.equal(normalizePlatformSelection('youtube'), 'youtube');
// The seventh preset persists like the rest (the round-trip loop above
// covers it too; pinned here so a dropped id fails by name).
assert.equal(normalizePlatformSelection('whatsapp-status'), 'whatsapp-status');
{
  const storage = memoryStorage({ [PLATFORM_SELECTION_KEY]: 'whatsapp-status' });
  assert.equal(loadPlatformSelection(storage), 'whatsapp-status',
    'stored whatsapp-status loads as itself, not generic');
}
// The eighth preset persists like the rest (round-trip loop covers it
// too; pinned here so a dropped id fails by name).
assert.equal(normalizePlatformSelection('linkedin'), 'linkedin');
{
  const storage = memoryStorage({ [PLATFORM_SELECTION_KEY]: 'linkedin' });
  assert.equal(loadPlatformSelection(storage), 'linkedin',
    'stored linkedin loads as itself, not generic');
}

// The ninth preset persists like the rest (round-trip loop covers it
// too; pinned here so a dropped id fails by name).
assert.equal(normalizePlatformSelection('snapchat-spotlight'), 'snapchat-spotlight');
{
  const storage = memoryStorage({ [PLATFORM_SELECTION_KEY]: 'snapchat-spotlight' });
  assert.equal(loadPlatformSelection(storage), 'snapchat-spotlight',
    'stored snapchat-spotlight loads as itself, not generic');
}

// The tenth preset persists like the rest (round-trip loop covers it
// too; pinned here so a dropped id fails by name).
assert.equal(normalizePlatformSelection('x-video'), 'x-video');
{
  const storage = memoryStorage({ [PLATFORM_SELECTION_KEY]: 'x-video' });
  assert.equal(loadPlatformSelection(storage), 'x-video',
    'stored x-video loads as itself, not generic');
}

// The eleventh preset persists like the rest (round-trip loop covers it
// too; pinned here so a dropped id fails by name).
assert.equal(normalizePlatformSelection('threads'), 'threads');
{
  const storage = memoryStorage({ [PLATFORM_SELECTION_KEY]: 'threads' });
  assert.equal(loadPlatformSelection(storage), 'threads',
    'stored threads loads as itself, not generic');
}

// The twelfth preset persists like the rest (round-trip loop covers it
// too; pinned here so a dropped id fails by name).
assert.equal(normalizePlatformSelection('kwai'), 'kwai');
{
  const storage = memoryStorage({ [PLATFORM_SELECTION_KEY]: 'kwai' });
  assert.equal(loadPlatformSelection(storage), 'kwai',
    'stored kwai loads as itself, not generic');
}

// The thirteenth preset persists like the rest (round-trip loop covers it
// too; pinned here so a dropped id fails by name).
assert.equal(normalizePlatformSelection('pinterest'), 'pinterest');
{
  const storage = memoryStorage({ [PLATFORM_SELECTION_KEY]: 'pinterest' });
  assert.equal(loadPlatformSelection(storage), 'pinterest',
    'stored pinterest loads as itself, not generic');
}

// The fourteenth preset persists like the rest (round-trip loop covers it
// too; pinned here so a dropped id fails by name).
assert.equal(normalizePlatformSelection('telegram'), 'telegram');
{
  const storage = memoryStorage({ [PLATFORM_SELECTION_KEY]: 'telegram' });
  assert.equal(loadPlatformSelection(storage), 'telegram',
    'stored telegram loads as itself, not generic');
}

// The fifteenth preset persists like the rest (round-trip loop covers it
// too; pinned here so a dropped id fails by name).
assert.equal(normalizePlatformSelection('likee'), 'likee');
{
  const storage = memoryStorage({ [PLATFORM_SELECTION_KEY]: 'likee' });
  assert.equal(loadPlatformSelection(storage), 'likee',
    'stored likee loads as itself, not generic');
}

// Saving an unknown selection stores generic, not the unknown value.
{
  const storage = memoryStorage();
  savePlatformSelection('not-a-platform', storage);
  assert.equal(storage.data.get(PLATFORM_SELECTION_KEY), 'generic', 'save unknown stores generic');
  savePlatformSelection('custom', storage);
  assert.equal(storage.data.get(PLATFORM_SELECTION_KEY), 'generic', "save 'custom' stores generic");
}

// Throwing storage (private mode, quota) never throws out of load/save.
const throwing: PlatformSelectionStorage = {
  getItem: () => { throw new Error('denied'); },
  setItem: () => { throw new Error('denied'); },
};
assert.equal(loadPlatformSelection(throwing), 'generic', 'throwing getItem -> generic');
savePlatformSelection('tiktok', throwing); // must not throw

// Same-tab subscribers hear about a save (preview stays mounted behind the
// export dialog); unsubscribing stops the notifications.
{
  const seen: string[] = [];
  const unsubscribe = subscribePlatformSelection((selection) => seen.push(selection));
  savePlatformSelection('instagram-reels', memoryStorage());
  savePlatformSelection('bogus', memoryStorage());
  unsubscribe();
  savePlatformSelection('tiktok', memoryStorage());
  assert.deepEqual(seen, ['instagram-reels', 'generic'], 'subscribers get normalized selections');
}

// Wiring guard: both pickers go through this module — the raw key literal
// lives here only, so the two sides cannot drift onto different keys again.
const panel = readFileSync(new URL('../components/PreviewPanel.tsx', import.meta.url), 'utf8');
const dialog = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
const model = readFileSync(new URL('./useExportDialogModel.ts', import.meta.url), 'utf8');
for (const [name, source] of [['PreviewPanel', panel], ['ExportDialogTabs', dialog]] as const) {
  assert.match(source, /from '[^']*platformSelection'/, `${name} imports the shared selection module`);
  assert.ok(source.includes('loadPlatformSelection'), `${name} loads the shared selection`);
  assert.ok(source.includes('savePlatformSelection'), `${name} saves the shared selection`);
  assert.doesNotMatch(source, /cc\.safeZonePlatform\.v1/, `${name} does not hard-code the storage key`);
}
assert.ok(panel.includes('subscribePlatformSelection'), 'PreviewPanel follows export-dialog changes live');
assert.ok(model.includes('loadPlatformSelection'), 'export model seeds settings from the shared selection');
assert.doesNotMatch(model, /cc\.safeZonePlatform\.v1/, 'export model does not hard-code the storage key');

console.log(`platformSelection.verify OK (${PLATFORM_PRESETS.length} presets + generic, shared key pinned)`);
