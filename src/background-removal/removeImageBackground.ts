/**
 * Image background removal → PNG with alpha. One frame, so the mask is
 * upscaled in JS (bilinear) and multiplied into the full-resolution pixels.
 */
import { applyAlpha, featherRadiusFor, featherMask, refineMask, segmentationSize, upscaleMask } from './maskMath';
import { maskForSize, type PersonSegmenter } from './personSegmenter';
import { throwIfRemovalCancelled } from './removalPlan';

/** Stills get a sharper segmentation input than video (one inference only). */
const IMAGE_SEGMENT_SHORT_SIDE = 512;
const IMAGE_MAX_EDGE = 4096;

export interface ImageRemovalResult {
  blob: Blob;
  width: number;
  height: number;
}

function context(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas unavailable');
  return { canvas, ctx };
}

export async function removeImageBackground(
  src: string,
  segmenter: PersonSegmenter,
  signal: AbortSignal,
): Promise<ImageRemovalResult> {
  const response = await fetch(src, { signal });
  if (!response.ok) throw new Error(`could not read image (HTTP ${response.status})`);
  const bitmap = await createImageBitmap(await response.blob());
  try {
    throwIfRemovalCancelled(signal);
    const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const out = { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) };
    const inference = segmentationSize(out.width, out.height, IMAGE_SEGMENT_SHORT_SIDE);
    const infer = context(inference.width, inference.height);
    infer.ctx.drawImage(bitmap, 0, 0, inference.width, inference.height);
    const raw = segmenter.segment(infer.canvas);
    if (!raw) throw new Error('segmentation failed for this image');
    const refined = refineMask(maskForSize(raw, inference.width, inference.height));
    const mask = featherMask(refined, inference.width, inference.height, featherRadiusFor(inference));
    throwIfRemovalCancelled(signal);
    const full = context(out.width, out.height);
    full.ctx.drawImage(bitmap, 0, 0, out.width, out.height);
    const pixels = full.ctx.getImageData(0, 0, out.width, out.height);
    applyAlpha(pixels.data, upscaleMask(mask, inference.width, inference.height, out.width, out.height));
    full.ctx.putImageData(pixels, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => full.canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG encoding failed');
    return { blob, width: out.width, height: out.height };
  } finally {
    bitmap.close();
  }
}
