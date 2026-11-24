/**
 * Browser-side person segmenter for background removal: reuses the shared
 * lazy MediaPipe runtime from src/geometry/mediapipe.ts (offline selfie
 * segmenter under /mediapipe) and exposes only the raw confidence mask.
 */
import { getMediaPipeRuntime, type PersonConfidenceMask } from '../geometry/mediapipe';

export interface PersonSegmenter {
  /** Person confidence for one frame drawn on `canvas`; null when the frame failed. */
  segment: (canvas: HTMLCanvasElement) => PersonConfidenceMask | null;
  delegate: 'CPU' | 'GPU';
}

export async function loadPersonSegmenter(signal: AbortSignal): Promise<PersonSegmenter> {
  const runtime = await getMediaPipeRuntime(signal);
  const segmentMask = runtime?.segmentMask;
  if (!runtime || !segmentMask) throw new Error('MediaPipe selfie segmenter is unavailable');
  return { segment: segmentMask, delegate: runtime.delegate };
}

/** Resample a mask to exactly `width`×`height` (nearest) when the model output size differs. */
export function maskForSize(mask: PersonConfidenceMask, width: number, height: number): Float32Array {
  if (mask.width === width && mask.height === height) return mask.data;
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(mask.height - 1, Math.floor(((y + 0.5) / height) * mask.height));
    for (let x = 0; x < width; x++) {
      const sx = Math.min(mask.width - 1, Math.floor(((x + 0.5) / width) * mask.width));
      out[y * width + x] = mask.data[sy * mask.width + sx] ?? 0;
    }
  }
  return out;
}
