import {
  normalizeBatchSelection,
} from './platformBatchExport';
import type { PlatformPresetId } from './platformPresets';

/**
 * Persisted batch multi-platform selection, per project.
 *
 * The export dialog remounts on every open, so without this the batch
 * checkboxes reset to just the single-export preset each time and a
 * carefully ticked multi-platform list is lost on close. Storage
 * ('cc.batchSelection.v1', following the 'cc.publishMeta.v3' pattern in
 * platformPublishMeta.ts) is a JSON map of projectId to
 * { selected, updatedAt }, pruned to the most recently updated projects
 * so one project's ticks never leak into another project's dialog.
 *
 * The load result distinguishes two states the dialog must not merge:
 *  - null: nothing usable was ever saved for this project — the caller
 *    seeds from the single-export preset, exactly as before this module.
 *  - []:   a selection WAS saved and it is empty (the user unticked
 *    everything on purpose) — it stays empty and is never re-seeded.
 *
 * Corrupt storage never throws and never leaks into the dialog:
 * unparseable JSON, a non-object root, a missing entry, or an entry
 * whose `selected` is not an array are not understandable at all, so
 * they read as null (seed as before). An array IS understandable, so it
 * is cleaned with normalizeBatchSelection (unknown ids and duplicates
 * dropped, preset-list order) — even when cleaning leaves [], because
 * something was saved for this project and re-seeding would override
 * the user's stored choice with a guess.
 *
 * Pure normalize + injectable storage, following platformSelection.ts
 * and platformPublishMeta.ts. Empty / whitespace project ids mean "no
 * project": load returns null and save is a no-op, rather than a shared
 * bucket leaking one project's ticks into another.
 */
export const PLATFORM_BATCH_SELECTION_KEY = 'cc.batchSelection.v1';

/** Most projects whose batch selection is kept; older entries prune
 * away (same cap as publish meta). */
export const BATCH_SELECTION_MAX_PROJECTS = 50;

export interface PlatformBatchSelectionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

interface StoredBatchSelectionEntry {
  selected: PlatformPresetId[];
  updatedAt: number;
}

function resolveStorage(
  storage?: PlatformBatchSelectionStorage,
): PlatformBatchSelectionStorage | undefined {
  try {
    return storage ?? globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

/** Empty / whitespace project ids mean "no project" (see header). */
function projectKey(projectId?: string): string {
  return typeof projectId === 'string' ? projectId.trim() : '';
}

function stampOf(raw: Record<string, unknown>): number {
  return typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
    ? raw.updatedAt
    : 0;
}

/**
 * The per-project map as a real Map, so hostile project ids like
 * '__proto__' or 'constructor' are ordinary keys and stored JSON can
 * never pollute Object.prototype. Corrupt JSON / non-object roots read
 * as an empty map; entries whose `selected` is not an array are dropped
 * (unreadable — that project reads as "nothing saved"), kept entries
 * are normalized. Never throws.
 */
function readBatchSelectionMap(
  store: PlatformBatchSelectionStorage | undefined,
): Map<string, StoredBatchSelectionEntry> {
  const entries = new Map<string, StoredBatchSelectionEntry>();
  try {
    const stored = store?.getItem(PLATFORM_BATCH_SELECTION_KEY);
    if (!stored) return entries;
    const parsed: unknown = JSON.parse(stored);
    if (!isRecord(parsed)) return entries;
    for (const [id, raw] of Object.entries(parsed)) {
      if (!isRecord(raw) || !Array.isArray(raw.selected)) continue;
      entries.set(id, {
        selected: normalizeBatchSelection(raw.selected),
        updatedAt: stampOf(raw),
      });
    }
  } catch {
    // Blocked/corrupt storage reads as "no saved selection yet".
  }
  return entries;
}

/**
 * This project's saved batch selection, or null when nothing usable was
 * ever saved for it (caller seeds from the single-export preset). A
 * saved empty selection returns [] and must not be re-seeded. Corrupt
 * storage loads as null, never throws.
 */
export function loadPlatformBatchSelection(
  projectId?: string,
  storage?: PlatformBatchSelectionStorage,
): PlatformPresetId[] | null {
  const id = projectKey(projectId);
  if (!id) return null;
  const entry = readBatchSelectionMap(resolveStorage(storage)).get(id);
  return entry ? [...entry.selected] : null;
}

/** Persists the normalized selection for this project (an empty array
 * is stored as empty — that is the user's deliberate choice, distinct
 * from never having saved) and returns it, preserving every other
 * project; the map is pruned to the BATCH_SELECTION_MAX_PROJECTS most
 * recently updated. Storage failure is silent: the selection still
 * applies to this session through component state. */
export function savePlatformBatchSelection(
  selected: readonly unknown[],
  projectId?: string,
  storage?: PlatformBatchSelectionStorage,
): PlatformPresetId[] {
  const next = normalizeBatchSelection(selected);
  const id = projectKey(projectId);
  if (!id) return next;
  const store = resolveStorage(storage);
  try {
    const entries = readBatchSelectionMap(store);
    entries.set(id, { selected: next, updatedAt: Date.now() });
    // Prune to the most recently updated projects; the entry just saved
    // is always kept, so hostile future stamps cannot evict fresh ticks.
    const others = [...entries]
      .filter(([entryId]) => entryId !== id)
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .slice(0, BATCH_SELECTION_MAX_PROJECTS - 1);
    const kept = new Map<string, StoredBatchSelectionEntry>([
      [id, entries.get(id) as StoredBatchSelectionEntry],
      ...others,
    ]);
    // Null-prototype object: '__proto__' stays an own key in the JSON.
    const serialized: Record<string, StoredBatchSelectionEntry> = Object.create(null);
    for (const [entryId, entry] of kept) serialized[entryId] = entry;
    store?.setItem(PLATFORM_BATCH_SELECTION_KEY, JSON.stringify(serialized));
  } catch {
    // Selection still applies for this session when storage is unavailable.
  }
  return next;
}
