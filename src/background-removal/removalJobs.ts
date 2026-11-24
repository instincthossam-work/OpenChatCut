/**
 * Single-slot background-removal job store (no DOM). One removal runs at a
 * time — a weak laptop cannot afford two decoders + encoders — and every
 * entry point (clip menu, media pool, agent tool) shares the same progress
 * snapshot and Cancel.
 */
import {
  BackgroundRemovalCancelledError,
  isRemovalCancelled,
  removalProgress,
  type RemovalPhase,
} from './removalPlan';

export interface RemovalJobSnapshot {
  id: number;
  name: string;
  phase: RemovalPhase;
  /** 0..1 overall progress. */
  progress: number;
  framesDone: number;
  totalFrames: number;
  error?: string;
}

export interface RemovalJobControl {
  signal: AbortSignal;
  /** Report phase progress; throws BackgroundRemovalCancelledError once cancelled. */
  report: (phase: RemovalPhase, done?: number, total?: number) => void;
}

export class BackgroundRemovalBusyError extends Error {
  constructor() {
    super('a background removal is already running');
    this.name = 'BackgroundRemovalBusyError';
  }
}

type Listener = () => void;

let snapshot: RemovalJobSnapshot | null = null;
let active: AbortController | null = null;
let nextId = 1;
const listeners = new Set<Listener>();

function publish(next: RemovalJobSnapshot | null): void {
  snapshot = next;
  for (const listener of listeners) listener();
}

export function subscribeRemovalJob(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getRemovalJobSnapshot(): RemovalJobSnapshot | null {
  return snapshot;
}

export function isRemovalJobRunning(): boolean {
  return active !== null;
}

/** Cancel the running job (no-op when idle). */
export function cancelRemovalJob(): void {
  active?.abort(new BackgroundRemovalCancelledError());
}

/** Clear a finished job's banner. A running job cannot be dismissed, only cancelled. */
export function dismissRemovalJob(): void {
  if (!active && snapshot) publish(null);
}

/**
 * Run `work` as the single active job. Rejects with BackgroundRemovalBusyError
 * while another job runs. `external` (e.g. an agent run's abort) cancels too.
 * Progress notifications are coalesced to whole-percent changes.
 */
export async function runRemovalJob<T>(
  name: string,
  work: (control: RemovalJobControl) => Promise<T>,
  external?: AbortSignal,
): Promise<T> {
  if (active) throw new BackgroundRemovalBusyError();
  const controller = new AbortController();
  active = controller;
  const onExternalAbort = () => controller.abort(new BackgroundRemovalCancelledError());
  if (external?.aborted) onExternalAbort();
  else external?.addEventListener('abort', onExternalAbort, { once: true });
  const id = nextId++;
  let current: RemovalJobSnapshot = { id, name, phase: 'preparing', progress: 0, framesDone: 0, totalFrames: 0 };
  publish(current);
  const report = (phase: RemovalPhase, done = 0, total = 0): void => {
    if (controller.signal.aborted) throw new BackgroundRemovalCancelledError();
    const progress = removalProgress(phase, done, total);
    const changed = phase !== current.phase
      || Math.floor(progress * 100) !== Math.floor(current.progress * 100)
      || (phase === 'processing' && total !== current.totalFrames);
    current = { ...current, phase, progress, framesDone: done, totalFrames: total };
    if (changed) publish(current);
  };
  try {
    const result = await work({ signal: controller.signal, report });
    if (controller.signal.aborted) throw new BackgroundRemovalCancelledError();
    current = { ...current, phase: 'done', progress: 1 };
    return result;
  } catch (error) {
    const cancelled = controller.signal.aborted || isRemovalCancelled(error);
    current = cancelled
      ? { ...current, phase: 'cancelled' }
      : { ...current, phase: 'failed', error: error instanceof Error ? error.message : String(error) };
    throw cancelled && !(error instanceof BackgroundRemovalCancelledError) ? new BackgroundRemovalCancelledError() : error;
  } finally {
    external?.removeEventListener('abort', onExternalAbort);
    active = null;
    publish(current);
  }
}

/** Verification seam: forget the current snapshot (never call with a job running). */
export function __resetRemovalJobsForVerification(): void {
  active?.abort();
  active = null;
  snapshot = null;
  listeners.clear();
}
