import {
  PLATFORM_PRESETS,
  platformPresetById,
  type PlatformPreset,
  type PlatformPresetId,
} from './platformPresets';
import { platformVideoExportBase } from './platformSelection';

/**
 * Batch multi-platform export queue: one timeline exported to several
 * platform presets, sequentially, instead of repeating the single export
 * per platform by hand.
 *
 * This module is the pure queue model — building the job list, state
 * transitions, progress, failure isolation, cancellation — with no UI and
 * no export machinery. The dialog wires `runBatchExportQueue` to the
 * existing single-export path (one background job per item, awaited to a
 * terminal phase before the next starts), so a batch item is exactly a
 * normal platform export, just queued.
 */

export type BatchExportItemStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'cancelled';

export interface BatchExportItem {
  presetId: PlatformPresetId;
  /** Preset i18n label key; rendered through t() like the preset picker. */
  label: string;
  /** '<base>-<presetId>' via platformVideoExportBase (never stacked). */
  fileBase: string;
  /** fileBase + extension, e.g. 'my-video-tiktok.mp4'. */
  filename: string;
  status: BatchExportItemStatus;
  /** 0–100 for the running item when the executor reports it. */
  percent: number;
  /** Failure message key/text from the export job; null unless failed. */
  error: string | null;
}

export type BatchExportQueue = readonly BatchExportItem[];

/**
 * Toggle one preset in a multi-selection. Unknown ids are ignored (never
 * enter the selection), the result is deduped and kept in preset-list
 * order so the queue order is stable however the user clicked.
 */
export function toggleBatchSelection(
  selected: readonly unknown[],
  presetId: unknown,
): PlatformPresetId[] {
  const current = normalizeBatchSelection(selected);
  if (!platformPresetById(String(presetId))) return current;
  const id = presetId as PlatformPresetId;
  return normalizeBatchSelection(
    current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
  );
}

/** Valid preset ids only, deduped, in PLATFORM_PRESETS order. */
export function normalizeBatchSelection(selected: readonly unknown[]): PlatformPresetId[] {
  const wanted = new Set<string>();
  for (const entry of selected) {
    if (typeof entry === 'string' && platformPresetById(entry)) wanted.add(entry);
  }
  return PLATFORM_PRESETS.filter((preset) => wanted.has(preset.id)).map((preset) => preset.id);
}

export type BatchQuickSelection = 'all' | 'none' | 'vertical';

/**
 * One-click batch selections so ticking 15 platforms is not 15 clicks:
 * every platform, none, or just the vertical 9:16 ones (the short-form
 * set most exports target; the 4:5 feed and 16:9 presets stay out).
 * Always preset-list order; an unknown mode reads as 'none' rather than
 * throwing, matching the hostile-input handling above.
 */
export function quickBatchSelection(mode: unknown): PlatformPresetId[] {
  if (mode === 'all') return PLATFORM_PRESETS.map((preset) => preset.id);
  if (mode === 'vertical') {
    return PLATFORM_PRESETS
      .filter((preset) => preset.ratio === '9:16')
      .map((preset) => preset.id);
  }
  return [];
}

/**
 * Build the queue for a selection. `base` may already carry a platform
 * suffix (the dialog's current single-export base): platformVideoExportBase
 * strips any known suffix before adding each item's own, so names never
 * stack ('proj-tiktok' -> 'proj-youtube', not 'proj-tiktok-youtube').
 * Empty / all-unknown selection -> empty queue (caller disables the action).
 */
export function buildBatchExportQueue(
  base: string,
  selected: readonly unknown[],
  extension = 'mp4',
): BatchExportItem[] {
  const ext = extension.replace(/^\./, '') || 'mp4';
  return normalizeBatchSelection(selected).map((presetId) => {
    const preset = platformPresetById(presetId) as PlatformPreset;
    const fileBase = platformVideoExportBase(base, presetId);
    return {
      presetId,
      label: preset.label,
      fileBase,
      filename: `${fileBase}.${ext}`,
      status: 'pending' as const,
      percent: 0,
      error: null,
    };
  });
}

function mapItem(
  queue: BatchExportQueue,
  presetId: PlatformPresetId,
  transform: (item: BatchExportItem) => BatchExportItem,
): BatchExportItem[] {
  return queue.map((item) => (item.presetId === presetId ? transform(item) : item));
}

/** First pending item, or null when nothing is left to run. */
export function nextPendingBatchItem(queue: BatchExportQueue): BatchExportItem | null {
  return queue.find((item) => item.status === 'pending') ?? null;
}

export function startBatchItem(queue: BatchExportQueue, presetId: PlatformPresetId): BatchExportItem[] {
  return mapItem(queue, presetId, (item) => (
    item.status === 'pending' ? { ...item, status: 'running', percent: 0, error: null } : item
  ));
}

export function updateBatchItemPercent(
  queue: BatchExportQueue,
  presetId: PlatformPresetId,
  percent: number,
): BatchExportItem[] {
  const clamped = Number.isFinite(percent) ? Math.max(0, Math.min(100, Math.round(percent))) : 0;
  return mapItem(queue, presetId, (item) => (
    item.status === 'running' ? { ...item, percent: clamped } : item
  ));
}

export function completeBatchItem(queue: BatchExportQueue, presetId: PlatformPresetId): BatchExportItem[] {
  return mapItem(queue, presetId, (item) => (
    item.status === 'running' ? { ...item, status: 'done', percent: 100, error: null } : item
  ));
}

export function failBatchItem(
  queue: BatchExportQueue,
  presetId: PlatformPresetId,
  error: string | null,
): BatchExportItem[] {
  return mapItem(queue, presetId, (item) => (
    item.status === 'running' ? { ...item, status: 'failed', error } : item
  ));
}

/**
 * Cancel everything that has not started yet. A running item is left
 * alone here — stopping it is the export job's own cancel; the queue then
 * records its outcome (cancelled/failed) when it settles.
 */
export function cancelRemainingBatchItems(queue: BatchExportQueue): BatchExportItem[] {
  return queue.map((item) => (
    item.status === 'pending' ? { ...item, status: 'cancelled' as const } : item
  ));
}

/** Record a running item the user cancelled mid-export. */
export function cancelBatchItem(queue: BatchExportQueue, presetId: PlatformPresetId): BatchExportItem[] {
  return mapItem(queue, presetId, (item) => (
    item.status === 'running' ? { ...item, status: 'cancelled' } : item
  ));
}

export interface BatchExportProgress {
  total: number;
  pending: number;
  running: number;
  done: number;
  failed: number;
  cancelled: number;
  /** Terminal items / total, 0–100. Empty queue reports 0, not 100. */
  percent: number;
  finished: boolean;
}

export function batchExportProgress(queue: BatchExportQueue): BatchExportProgress {
  const count = (status: BatchExportItemStatus) => queue.filter((item) => item.status === status).length;
  const done = count('done');
  const failed = count('failed');
  const cancelled = count('cancelled');
  const terminal = done + failed + cancelled;
  return {
    total: queue.length,
    pending: count('pending'),
    running: count('running'),
    done,
    failed,
    cancelled,
    percent: queue.length === 0 ? 0 : Math.round((terminal / queue.length) * 100),
    finished: queue.length > 0 && terminal === queue.length,
  };
}

/**
 * Presets worth re-running after a batch: the failed and cancelled items
 * only, deduped and in preset-list order (via normalizeBatchSelection),
 * so retrying never re-exports a platform that already succeeded.
 * Empty queue, all done, or only pending/running items -> [].
 */
export function retryableBatchPresetIds(queue: BatchExportQueue): PlatformPresetId[] {
  return normalizeBatchSelection(
    queue
      .filter((item) => item.status === 'failed' || item.status === 'cancelled')
      .map((item) => item.presetId),
  );
}

/**
 * Build the queue for retrying the selected failed/cancelled items of a
 * previous batch, preserving the whole previous queue in its original
 * order instead of replacing it with just the retried subset: done items
 * stay exactly as they were (old fileBase/filename, 100%), so the batch
 * summary remains complete and a retry never erases the evidence that a
 * platform already succeeded — nor re-exports it, since the runner only
 * executes pending items. Selected failed/cancelled items reset to
 * pending with fresh names from the current `base` (same naming as
 * buildBatchExportQueue, so a renamed project retries under its new
 * name); unselected failed/cancelled items stay as they are. A
 * pending/running item in `previous` (a finished summary has none; this
 * is the interrupted edge) becomes cancelled and is not reset even when
 * selected — retry is for failed/cancelled only. Duplicate presetIds in
 * `previous` keep the first occurrence; selected ids that are unknown
 * or not in `previous` are ignored. When no selected item is actually
 * retryable the result is [] so the caller starts no empty session
 * (which would re-stamp the summary's savedAt for nothing).
 */
export function buildBatchRetryQueue(
  previous: BatchExportQueue,
  base: string,
  selected: readonly unknown[],
  extension = 'mp4',
): BatchExportItem[] {
  const ext = extension.replace(/^\./, '') || 'mp4';
  const wanted = new Set(
    selected.filter((entry): entry is string => typeof entry === 'string'),
  );
  const seen = new Set<string>();
  const queue: BatchExportItem[] = [];
  let reset = 0;
  for (const item of previous) {
    if (seen.has(item.presetId)) continue;
    seen.add(item.presetId);
    if (item.status === 'pending' || item.status === 'running') {
      queue.push({ ...item, status: 'cancelled' });
    } else if (
      (item.status === 'failed' || item.status === 'cancelled')
      && wanted.has(item.presetId)
    ) {
      const fileBase = platformVideoExportBase(base, item.presetId);
      queue.push({
        ...item,
        fileBase,
        filename: `${fileBase}.${ext}`,
        status: 'pending',
        percent: 0,
        error: null,
      });
      reset += 1;
    } else {
      queue.push(item);
    }
  }
  return reset > 0 ? queue : [];
}

/**
 * What one item's executor reports back. 'cancelled' is distinct from a
 * thrown failure so a user-cancelled running item is not shown as failed;
 * anything thrown (or an explicit failed result) marks only that item.
 */
export type BatchExportItemOutcome =
  | { status: 'done' }
  | { status: 'failed'; error: string | null }
  | { status: 'cancelled' };

export interface RunBatchExportQueueOptions {
  /** Checked before each item starts; true cancels all remaining items. */
  shouldCancel?: () => boolean;
  /** Called with the fresh queue after every transition. */
  onUpdate?: (queue: BatchExportItem[]) => void;
}

/**
 * Run the queue sequentially. Failure isolation: an item that throws or
 * reports failed is recorded and the next item still runs — one bad
 * platform never kills the rest of the batch. Cancellation is checked
 * between items; cancelling the running item itself is the executor's
 * business (it reports 'cancelled' when its job settles that way).
 */
export async function runBatchExportQueue(
  initial: BatchExportQueue,
  execute: (
    item: BatchExportItem,
    reportPercent: (percent: number) => void,
  ) => Promise<BatchExportItemOutcome>,
  options: RunBatchExportQueueOptions = {},
): Promise<BatchExportItem[]> {
  let queue: BatchExportItem[] = [...initial];
  const publish = () => options.onUpdate?.(queue);
  for (;;) {
    if (options.shouldCancel?.()) {
      queue = cancelRemainingBatchItems(queue);
      publish();
      break;
    }
    const next = nextPendingBatchItem(queue);
    if (!next) break;
    queue = startBatchItem(queue, next.presetId);
    publish();
    let outcome: BatchExportItemOutcome;
    try {
      outcome = await execute(next, (percent) => {
        queue = updateBatchItemPercent(queue, next.presetId, percent);
        publish();
      });
    } catch (reason) {
      outcome = {
        status: 'failed',
        error: reason instanceof Error ? reason.message : String(reason),
      };
    }
    queue = outcome.status === 'done'
      ? completeBatchItem(queue, next.presetId)
      : outcome.status === 'cancelled'
        ? cancelBatchItem(queue, next.presetId)
        : failBatchItem(queue, next.presetId, outcome.error);
    publish();
  }
  return queue;
}
