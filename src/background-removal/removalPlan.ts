/**
 * Pure planning for background removal: frame plan, progress mapping, cancel
 * semantics and output naming. No DOM, no media APIs.
 */
import { MAX_OUTPUT_EDGE, SEGMENT_SHORT_SIDE, outputSize, segmentationSize, type MaskSize } from './maskMath';

export type RemovalPhase = 'preparing' | 'processing' | 'saving' | 'done' | 'cancelled' | 'failed';
export type RemovalSourceKind = 'video' | 'image';

export interface VideoRemovalPlanInput {
  width: number;
  height: number;
  durationSeconds: number;
  /** Desired output frame rate (project fps); constant so import never re-times it. */
  frameRate: number;
  maxOutputEdge?: number;
  segmentShortSide?: number;
}

export interface VideoRemovalPlan {
  output: MaskSize;
  inference: MaskSize;
  frameRate: number;
  durationSeconds: number;
  /** Expected processed frames — progress denominator, never an allocation size. */
  totalFrames: number;
}

/** Output rates are clamped to a sane 1..120 fps; non-finite input falls back to 30. */
export function normalizeFrameRate(frameRate: number): number {
  if (!Number.isFinite(frameRate) || frameRate <= 0) return 30;
  return Math.min(120, Math.max(1, frameRate));
}

export function planVideoRemoval(input: VideoRemovalPlanInput): VideoRemovalPlan {
  const frameRate = normalizeFrameRate(input.frameRate);
  const durationSeconds = Number.isFinite(input.durationSeconds) && input.durationSeconds > 0 ? input.durationSeconds : 0;
  const output = outputSize(input.width, input.height, input.maxOutputEdge ?? MAX_OUTPUT_EDGE);
  return {
    output,
    inference: segmentationSize(output.width, output.height, input.segmentShortSide ?? SEGMENT_SHORT_SIDE),
    frameRate,
    durationSeconds,
    totalFrames: Math.max(1, Math.ceil(durationSeconds * frameRate)),
  };
}

const PROCESS_START = 0.03;
const PROCESS_END = 0.9;
const SAVE_END = 0.99;

/**
 * Overall 0..1 progress. Processing owns 3–90%; saving (upload + import)
 * owns 90–99%; only `done` reports 1. Ratios are clamped and monotone in
 * `done` for a fixed phase.
 */
export function removalProgress(phase: RemovalPhase, done: number, total: number): number {
  const ratio = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  switch (phase) {
    case 'preparing': return 0;
    case 'processing': return PROCESS_START + (PROCESS_END - PROCESS_START) * ratio;
    case 'saving': return PROCESS_END + (SAVE_END - PROCESS_END) * ratio;
    case 'done': return 1;
    default: return 0;
  }
}

/** Thrown when the user (or the agent run) cancels a removal. */
export class BackgroundRemovalCancelledError extends Error {
  constructor() {
    super('background removal cancelled');
    this.name = 'BackgroundRemovalCancelledError';
  }
}

export function isRemovalCancelled(error: unknown): boolean {
  if (error instanceof BackgroundRemovalCancelledError) return true;
  const name = (error as { name?: unknown } | null)?.name;
  return name === 'AbortError' || name === 'ConversionCanceledError';
}

export function throwIfRemovalCancelled(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new BackgroundRemovalCancelledError();
}

/** Media kinds the segmenter can cut out (gif/svg/audio/MG are out of scope). */
export function removalSourceKind(kind: string | undefined): RemovalSourceKind | null {
  if (kind === 'video') return 'video';
  if (kind === 'image') return 'image';
  return null;
}

/** `clip.mp4` → `clip-nobg.webm` / `photo.jpg` → `photo-nobg.png`. */
export function removalOutputName(name: string, kind: RemovalSourceKind): string {
  const base = (name.trim() || 'media').replace(/\.[a-z0-9]{1,5}$/i, '').replace(/-nobg$/i, '');
  return `${base}-nobg.${kind === 'video' ? 'webm' : 'png'}`;
}

export function removalOutputMime(kind: RemovalSourceKind): string {
  return kind === 'video' ? 'video/webm' : 'image/png';
}
