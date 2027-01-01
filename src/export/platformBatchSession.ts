import type { BatchExportItem } from './platformBatchExport';

/**
 * Batch export session: the queue + running flag for one multi-platform
 * batch, owned by the editor workspace (next to the export job store)
 * instead of the export dialog. Closing the dialog therefore keeps the
 * queue visible on reopen, batch cancel still reaches the running item,
 * and a second export cannot start while a batch is running — the dialog
 * is only a view onto this session.
 *
 * Same store pattern as backgroundExportStore: a frozen snapshot,
 * getSnapshot/subscribe for useSyncExternalStore. The cancel flag and the
 * current job id are session internals, not snapshot state: they are read
 * imperatively by the queue runner / cancel actions, never rendered.
 *
 * A session can be seeded with a restored queue (initialQueue, from
 * platformBatchSummary) so the last batch's summary survives page /
 * project close, and onQueueChange persists the queue as it changes.
 * The callback fires only when the queue's status signature changes
 * (each item's presetId:status:error), never on percent-only ticks, so
 * persistence is not spammed by progress updates; the initial queue
 * does not trigger it either (it was just loaded from storage).
 *
 * The snapshot also carries savedAt: when the current queue was last
 * persisted (epoch ms), seeded from the restored summary's savedAt and
 * re-stamped here at the same moment onQueueChange fires, so the
 * dialog can say when the finished batch ran. A signature change to a
 * non-empty queue stamps now — a new batch therefore replaces the old
 * summary's time as soon as it starts (the finished-summary line is
 * hidden while it runs anyway) and the final status transition leaves
 * the finish time; clearing to an empty queue drops it to null, as
 * does an unknown restored time.
 */

export interface PlatformBatchSessionOptions {
  /** Restored last-batch summary; shown as a finished queue, not running. */
  initialQueue?: readonly BatchExportItem[];
  /** When the restored summary was last saved (epoch ms); null/omitted
   * when unknown. Ignored when there is no initial queue. */
  initialSavedAt?: number | null;
  /** Persist the queue; called only on status-signature changes. */
  onQueueChange?: (queue: readonly BatchExportItem[]) => void;
}

/** What persistence cares about: which presets, in which state, with
 * which failure. Percent is deliberately excluded. */
function queueStatusSignature(queue: readonly BatchExportItem[]): string {
  return JSON.stringify(queue.map((item) => [item.presetId, item.status, item.error]));
}

export interface PlatformBatchSessionSnapshot {
  queue: readonly BatchExportItem[];
  running: boolean;
  /** When the queue was last persisted (epoch ms); null when unknown
   * or when there is no summary. */
  savedAt: number | null;
}

export interface PlatformBatchSession {
  getSnapshot(): PlatformBatchSessionSnapshot;
  subscribe(listener: () => void): () => void;
  /**
   * Begin a batch with `queue`. Returns false (and changes nothing) when a
   * batch is already running, so a reopened dialog can never start a
   * second queue alongside the first. A successful start clears any stale
   * cancel request / current job id from the previous batch.
   */
  tryStart(queue: readonly BatchExportItem[]): boolean;
  /** Publish the runner's latest queue (every transition). */
  update(queue: readonly BatchExportItem[]): void;
  /** Track which background job the running item is, for cancel. */
  setCurrentJobId(jobId: string | null): void;
  isCancelRequested(): boolean;
  /**
   * Mark the batch cancelled and return the currently running job id (or
   * null between items) so the caller can cancel that job itself.
   */
  requestCancel(): string | null;
  /**
   * End the batch: running=false, no current job. The final queue stays in
   * the snapshot as the last batch's summary until the next tryStart.
   */
  finish(): void;
  /**
   * Dismiss the finished batch's summary: clear the queue so the dialog
   * stops showing it (and persistence drops the project's stored entry
   * via onQueueChange). Returns false (and changes nothing) while a
   * batch is running or when the queue is already empty.
   */
  clearSummary(): boolean;
}

export function createPlatformBatchSession(
  options: PlatformBatchSessionOptions = {},
): PlatformBatchSession {
  const initialQueue = options.initialQueue ?? [];
  let snapshot: PlatformBatchSessionSnapshot = Object.freeze({
    queue: Object.freeze([...initialQueue]),
    running: false,
    savedAt: initialQueue.length > 0 ? options.initialSavedAt ?? null : null,
  });
  let cancelRequested = false;
  let currentJobId: string | null = null;
  let lastSignature = queueStatusSignature(snapshot.queue);
  const listeners = new Set<() => void>();

  const publish = (queue: readonly BatchExportItem[], running: boolean) => {
    const signature = queueStatusSignature(queue);
    // A signature change is exactly when the queue is persisted, so it
    // is also when savedAt moves: now for a real queue, null once the
    // summary is cleared. Percent-only publishes keep the old stamp.
    const savedAt = signature !== lastSignature
      ? (queue.length > 0 ? Date.now() : null)
      : snapshot.savedAt;
    snapshot = Object.freeze({ queue: Object.freeze([...queue]), running, savedAt });
    for (const listener of listeners) listener();
    if (signature !== lastSignature) {
      lastSignature = signature;
      try {
        options.onQueueChange?.(snapshot.queue);
      } catch {
        // Persistence must never break the running batch.
      }
    }
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    tryStart(queue) {
      if (snapshot.running) return false;
      cancelRequested = false;
      currentJobId = null;
      publish(queue, true);
      return true;
    },
    update(queue) {
      publish(queue, snapshot.running);
    },
    setCurrentJobId(jobId) {
      currentJobId = jobId;
    },
    isCancelRequested: () => cancelRequested,
    requestCancel() {
      cancelRequested = true;
      return currentJobId;
    },
    finish() {
      currentJobId = null;
      publish(snapshot.queue, false);
    },
    clearSummary() {
      if (snapshot.running || snapshot.queue.length === 0) return false;
      cancelRequested = false;
      currentJobId = null;
      publish([], false);
      return true;
    },
  };
}
