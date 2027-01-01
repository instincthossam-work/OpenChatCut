import type {
  BatchExportItem,
  BatchExportItemStatus,
} from './platformBatchExport';
import { platformPresetById } from './platformPresets';

/**
 * Persisted batch-export queue summary, per project.
 *
 * The batch session (platformBatchSession.ts) lives in the editor
 * workspace, so closing the export dialog keeps the last batch's queue —
 * but closing the page or switching projects used to lose it entirely:
 * the finished summary and the retry-failed list vanished with the
 * in-memory session. This module persists the queue so a reopened
 * project restores it into a fresh session (see useEditorWorkspaceUi),
 * where the dialog renders it exactly like a just-finished batch,
 * summary and retry button included.
 *
 * Storage ('cc.batchSummary.v1', mirroring platformBatchSelection.ts) is
 * a JSON map of projectId to { items, updatedAt, savedAt }, pruned to
 * the most recently updated projects so one project's summary never
 * leaks into another project's dialog. Each stored item keeps only what
 * cannot be re-derived: { presetId, fileBase, filename, status, error }.
 * The label is re-derived from the preset on load and percent is derived
 * from the status (done -> 100, anything else -> 0), so neither is
 * stored. `updatedAt` is the prune stamp; `savedAt` is the user-facing
 * last-save time (epoch ms) the dialog shows next to the finished
 * summary, so a restored summary says when that batch ran. Entries
 * saved before `savedAt` existed have no such field and load with
 * savedAt null (unknown) rather than guessing from the prune stamp,
 * and a corrupt savedAt (non-number, non-finite, non-positive, or past
 * the representable Date range) also reads as unknown instead of
 * failing the load.
 *
 * Restore semantics: save stores statuses as-is, but load converts
 * 'pending' and 'running' items to 'cancelled'. A queue restored with
 * those statuses means the page/project closed mid-batch — those
 * exports were interrupted, never finished, and must not be presented
 * as done or still running. As 'cancelled' they are picked up by the
 * existing retryableBatchPresetIds, so the dialog's retry button
 * re-runs exactly the interrupted (and failed) platforms. This makes
 * save/load deliberately asymmetric for pending/running: save's return
 * value is the as-stored normalized queue with the original statuses,
 * while load returns the restored form with them converted.
 *
 * Normalization (shared by save and load) is defensive, because stored
 * JSON is untrusted input: an item must be a record with a known
 * presetId (unknown presets dropped, duplicate presetIds keep the first
 * occurrence), non-empty string fileBase/filename (each truncated to
 * 300 chars — a long name is still a usable name, so it is kept rather
 * than dropped), and one of the five known statuses (anything else
 * drops the item). The error message is kept only for 'failed' items
 * (string, truncated to 500 chars) and is null otherwise.
 *
 * Saving an empty queue removes that project's entry (there is no
 * summary to restore) and writes the map back. Corrupt storage never
 * throws and never leaks into the dialog: unparseable JSON, a
 * non-object root, or unreadable entries read as no summary ([]).
 * Empty / whitespace project ids mean "no project": load returns []
 * and save is a no-op, rather than a shared bucket leaking one
 * project's summary into another. Pure normalize + injectable storage,
 * following platformBatchSelection.ts.
 */
export const PLATFORM_BATCH_SUMMARY_KEY = 'cc.batchSummary.v1';

/** Most projects whose batch summary is kept; older entries prune
 * away (same cap as batch selection / publish meta). */
export const BATCH_SUMMARY_MAX_PROJECTS = 50;

/** Stored fileBase/filename cap; longer names are truncated, not dropped. */
const MAX_NAME_LENGTH = 300;

/** Stored failure-message cap; longer messages are truncated. */
const MAX_ERROR_LENGTH = 500;

const KNOWN_STATUSES: ReadonlySet<string> = new Set<BatchExportItemStatus>([
  'pending',
  'running',
  'done',
  'failed',
  'cancelled',
]);

export interface PlatformBatchSummaryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** What actually lands in storage per item (label/percent re-derived). */
interface StoredBatchSummaryItem {
  presetId: string;
  fileBase: string;
  filename: string;
  status: BatchExportItemStatus;
  error: string | null;
}

interface StoredBatchSummaryEntry {
  items: StoredBatchSummaryItem[];
  updatedAt: number;
  /** Epoch ms of the last save; null when unknown (pre-savedAt entries
   * or a corrupt stored value). */
  savedAt: number | null;
}

/** A restored summary: the queue plus when it was last saved (null =
 * unknown, e.g. saved before savedAt existed). */
export interface PlatformBatchSummary {
  queue: BatchExportItem[];
  savedAt: number | null;
}

function resolveStorage(
  storage?: PlatformBatchSummaryStorage,
): PlatformBatchSummaryStorage | undefined {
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

/** Largest epoch ms a Date can represent; beyond it formatting breaks. */
const MAX_SAVED_AT = 8_640_000_000_000_000;

/**
 * The entry's last-save time, or null when unknown: entries saved
 * before savedAt existed have no field, and a corrupt value
 * (non-number, NaN/Infinity, zero/negative, past the Date range) must
 * read as unknown, never fail the load or render as a bogus date.
 */
function savedAtOf(raw: Record<string, unknown>): number | null {
  const { savedAt } = raw;
  return typeof savedAt === 'number'
    && Number.isFinite(savedAt)
    && savedAt > 0
    && savedAt <= MAX_SAVED_AT
    ? savedAt
    : null;
}

/**
 * Clean untrusted items into stored form, keeping queue order: unknown
 * presets, duplicate presetIds (first wins), bad statuses, and missing
 * or empty fileBase/filename drop the item; names truncate to 300
 * chars; the error survives only on 'failed' items (500-char cap).
 * Statuses are kept as-is here — the pending/running -> cancelled
 * restore conversion happens in load, not in normalization.
 */
function normalizeSummaryItems(rawItems: readonly unknown[]): StoredBatchSummaryItem[] {
  const seen = new Set<string>();
  const items: StoredBatchSummaryItem[] = [];
  for (const raw of rawItems) {
    if (!isRecord(raw)) continue;
    const { presetId, fileBase, filename, status, error } = raw;
    if (typeof presetId !== 'string' || !platformPresetById(presetId)) continue;
    if (seen.has(presetId)) continue;
    if (typeof fileBase !== 'string' || !fileBase.trim()) continue;
    if (typeof filename !== 'string' || !filename.trim()) continue;
    if (typeof status !== 'string' || !KNOWN_STATUSES.has(status)) continue;
    seen.add(presetId);
    items.push({
      presetId,
      fileBase: fileBase.slice(0, MAX_NAME_LENGTH),
      filename: filename.slice(0, MAX_NAME_LENGTH),
      status: status as BatchExportItemStatus,
      error: status === 'failed' && typeof error === 'string'
        ? error.slice(0, MAX_ERROR_LENGTH)
        : null,
    });
  }
  return items;
}

/** Stored form -> queue item: label from the preset, percent derived
 * from the status (done -> 100, anything else -> 0). */
function toBatchExportItem(item: StoredBatchSummaryItem): BatchExportItem {
  const preset = platformPresetById(item.presetId);
  return {
    presetId: item.presetId as BatchExportItem['presetId'],
    label: preset ? preset.label : item.presetId,
    fileBase: item.fileBase,
    filename: item.filename,
    status: item.status,
    percent: item.status === 'done' ? 100 : 0,
    error: item.error,
  };
}

/**
 * The per-project map as a real Map, so hostile project ids like
 * '__proto__' or 'constructor' are ordinary keys and stored JSON can
 * never pollute Object.prototype. Corrupt JSON / non-object roots read
 * as an empty map; entries whose `items` is not an array — or cleans
 * down to nothing — are dropped (unreadable, or no summary to restore),
 * kept entries are normalized. Never throws.
 */
function readBatchSummaryMap(
  store: PlatformBatchSummaryStorage | undefined,
): Map<string, StoredBatchSummaryEntry> {
  const entries = new Map<string, StoredBatchSummaryEntry>();
  try {
    const stored = store?.getItem(PLATFORM_BATCH_SUMMARY_KEY);
    if (!stored) return entries;
    const parsed: unknown = JSON.parse(stored);
    if (!isRecord(parsed)) return entries;
    for (const [id, raw] of Object.entries(parsed)) {
      if (!isRecord(raw) || !Array.isArray(raw.items)) continue;
      const items = normalizeSummaryItems(raw.items);
      if (items.length === 0) continue;
      entries.set(id, { items, updatedAt: stampOf(raw), savedAt: savedAtOf(raw) });
    }
  } catch {
    // Blocked/corrupt storage reads as "no saved summary yet".
  }
  return entries;
}

function writeBatchSummaryMap(
  store: PlatformBatchSummaryStorage | undefined,
  entries: Map<string, StoredBatchSummaryEntry>,
): void {
  // Null-prototype object: '__proto__' stays an own key in the JSON.
  const serialized: Record<string, StoredBatchSummaryEntry> = Object.create(null);
  for (const [entryId, entry] of entries) serialized[entryId] = entry;
  store?.setItem(PLATFORM_BATCH_SUMMARY_KEY, JSON.stringify(serialized));
}

/**
 * This project's restored batch summary, ready to seed a fresh batch
 * session: label re-derived from each preset, percent derived from the
 * status, and 'pending'/'running' items converted to 'cancelled' (the
 * page/project closed mid-batch, so they were interrupted and are
 * retryable — never presented as done). `savedAt` is when the summary
 * was last saved (epoch ms), or null when unknown (saved before
 * savedAt existed, or a corrupt stored value). Nothing saved, corrupt
 * storage, or no project id all load as an empty queue with savedAt
 * null. Never throws.
 */
export function loadPlatformBatchSummary(
  projectId?: string,
  storage?: PlatformBatchSummaryStorage,
): PlatformBatchSummary {
  const id = projectKey(projectId);
  if (!id) return { queue: [], savedAt: null };
  const entry = readBatchSummaryMap(resolveStorage(storage)).get(id);
  if (!entry) return { queue: [], savedAt: null };
  return {
    queue: entry.items.map((item) => toBatchExportItem(
      item.status === 'pending' || item.status === 'running'
        ? { ...item, status: 'cancelled' as const }
        : item,
    )),
    savedAt: entry.savedAt,
  };
}

/**
 * Persists the normalized queue for this project and returns it in
 * as-stored form — original statuses kept, including pending/running,
 * so the round-trip through load is where the interrupted -> cancelled
 * conversion happens (see header). Every save stamps savedAt with the
 * save time; an empty (or all-invalid) queue removes the project's
 * entry — savedAt included — instead of storing an empty summary.
 * Every other project is preserved; the map is pruned to the
 * BATCH_SUMMARY_MAX_PROJECTS most recently updated, with the entry just
 * saved always kept. Storage failure is silent: the queue still
 * applies to this session through the batch session itself.
 */
export function savePlatformBatchSummary(
  queue: readonly BatchExportItem[],
  projectId?: string,
  storage?: PlatformBatchSummaryStorage,
): BatchExportItem[] {
  const items = normalizeSummaryItems(queue);
  const normalized = items.map(toBatchExportItem);
  const id = projectKey(projectId);
  if (!id) return normalized;
  const store = resolveStorage(storage);
  try {
    const entries = readBatchSummaryMap(store);
    if (items.length === 0) {
      entries.delete(id);
      writeBatchSummaryMap(store, entries);
      return normalized;
    }
    const now = Date.now();
    entries.set(id, { items, updatedAt: now, savedAt: now });
    // Prune to the most recently updated projects; the entry just saved
    // is always kept, so hostile future stamps cannot evict it.
    const others = [...entries]
      .filter(([entryId]) => entryId !== id)
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .slice(0, BATCH_SUMMARY_MAX_PROJECTS - 1);
    writeBatchSummaryMap(store, new Map<string, StoredBatchSummaryEntry>([
      [id, entries.get(id) as StoredBatchSummaryEntry],
      ...others,
    ]));
  } catch {
    // Queue still applies for this session when storage is unavailable.
  }
  return normalized;
}
