/**
 * Pure mask math for background removal (no DOM): sizing, soft threshold,
 * feathering, temporal smoothing and bilinear upscaling. Masks are row-major
 * Float32Array person confidences in 0..1.
 *
 * Pipeline per frame: raw confidence → temporal smoothing (cuts flicker before
 * the threshold decision) → soft threshold → feather → upscale to output.
 */

export interface MaskSize {
  width: number;
  height: number;
}

/** Segmentation input short side. The selfie model itself runs at 256², so more is wasted CPU. */
export const SEGMENT_SHORT_SIDE = 256;
/** Output long-edge cap for generated video (encode cost on low-end laptops). */
export const MAX_OUTPUT_EDGE = 1920;
/** Confidence below LO is background, above HI foreground; smoothstep between. */
export const MASK_LOW = 0.35;
export const MASK_HIGH = 0.65;

const clamp01 = (value: number): number => (value <= 0 ? 0 : value >= 1 ? 1 : value);

function positiveDims(width: number, height: number): MaskSize {
  const w = Number.isFinite(width) && width > 0 ? width : 1;
  const h = Number.isFinite(height) && height > 0 ? height : 1;
  return { width: w, height: h };
}

/** Downscale so the short side is ≤ `shortSide` (never upscale), at least 2 px. */
export function segmentationSize(width: number, height: number, shortSide = SEGMENT_SHORT_SIDE): MaskSize {
  const dims = positiveDims(width, height);
  const scale = Math.min(1, shortSide / Math.min(dims.width, dims.height));
  return {
    width: Math.max(2, Math.round(dims.width * scale)),
    height: Math.max(2, Math.round(dims.height * scale)),
  };
}

/** Output dimensions: long edge ≤ `maxEdge`, even numbers (4:2:0 encoders need them). */
export function outputSize(width: number, height: number, maxEdge = MAX_OUTPUT_EDGE): MaskSize {
  const dims = positiveDims(width, height);
  const scale = Math.min(1, maxEdge / Math.max(dims.width, dims.height));
  const even = (value: number) => Math.max(2, Math.round((value * scale) / 2) * 2);
  return { width: even(dims.width), height: even(dims.height) };
}

/** Soft threshold: smoothstep(lo, hi, c). Writes into `out` (may alias `conf`). */
export function refineMask(
  conf: Float32Array,
  out: Float32Array = new Float32Array(conf.length),
  lo = MASK_LOW,
  hi = MASK_HIGH,
): Float32Array {
  const span = Math.max(1e-6, hi - lo);
  for (let i = 0; i < conf.length; i++) {
    const t = clamp01(((conf[i] ?? 0) - lo) / span);
    out[i] = t * t * (3 - 2 * t);
  }
  return out;
}

function boxBlurRows(src: Float32Array, dst: Float32Array, w: number, h: number, r: number): void {
  const norm = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[row + Math.min(w - 1, Math.max(0, k))] ?? 0;
    for (let x = 0; x < w; x++) {
      dst[row + x] = acc * norm;
      const add = Math.min(w - 1, x + r + 1);
      const sub = Math.max(0, x - r);
      acc += (src[row + add] ?? 0) - (src[row + sub] ?? 0);
    }
  }
}

function boxBlurCols(src: Float32Array, dst: Float32Array, w: number, h: number, r: number): void {
  const norm = 1 / (2 * r + 1);
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src[Math.min(h - 1, Math.max(0, k)) * w + x] ?? 0;
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = acc * norm;
      const add = Math.min(h - 1, y + r + 1);
      const sub = Math.max(0, y - r);
      acc += (src[add * w + x] ?? 0) - (src[sub * w + x] ?? 0);
    }
  }
}

/**
 * Feather the edge with two separable box-blur passes (≈ gaussian), clamped
 * at the borders. Radius is in mask pixels; 0 returns the input unchanged.
 */
export function featherMask(mask: Float32Array, width: number, height: number, radius: number): Float32Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0 || width < 1 || height < 1) return mask;
  const tmp = new Float32Array(mask.length);
  const out = new Float32Array(mask.length);
  boxBlurRows(mask, tmp, width, height, r);
  boxBlurCols(tmp, out, width, height, r);
  boxBlurRows(out, tmp, width, height, r);
  boxBlurCols(tmp, out, width, height, r);
  return out;
}

export interface TemporalSmoother {
  /** Blend `current` with the running mask; returns the (reused) smoothed buffer. */
  apply: (current: Float32Array) => Float32Array;
  reset: () => void;
}

/**
 * Motion-gated exponential smoothing. Small frame-to-frame differences
 * (segmenter flicker) are pulled toward the previous mask by `strength`;
 * differences ≥ `motionGate` (real motion) pass through unsmoothed so moving
 * edges do not ghost. A size change restarts the history.
 */
export function createTemporalSmoother(strength = 0.6, motionGate = 0.3): TemporalSmoother {
  const keep = clamp01(strength);
  const gate = Math.max(1e-6, motionGate);
  let state: Float32Array | null = null;
  return {
    apply(current) {
      if (!state || state.length !== current.length) {
        state = new Float32Array(current);
        return state;
      }
      for (let i = 0; i < current.length; i++) {
        const prev = state[i] ?? 0;
        const cur = current[i] ?? 0;
        const k = keep * Math.max(0, 1 - Math.abs(cur - prev) / gate);
        state[i] = cur + (prev - cur) * k;
      }
      return state;
    },
    reset() {
      state = null;
    },
  };
}

/** Bilinear upscale of a 0..1 mask to an 8-bit alpha plane (pixel-center aligned). */
export function upscaleMask(
  mask: Float32Array,
  maskWidth: number,
  maskHeight: number,
  width: number,
  height: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height);
  const sx = maskWidth / width;
  const sy = maskHeight / height;
  for (let y = 0; y < height; y++) {
    const fy = Math.min(maskHeight - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(maskHeight - 1, y0 + 1);
    const wy = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = Math.min(maskWidth - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(maskWidth - 1, x0 + 1);
      const wx = fx - x0;
      const top = (mask[y0 * maskWidth + x0] ?? 0) * (1 - wx) + (mask[y0 * maskWidth + x1] ?? 0) * wx;
      const bottom = (mask[y1 * maskWidth + x0] ?? 0) * (1 - wx) + (mask[y1 * maskWidth + x1] ?? 0) * wx;
      out[y * width + x] = Math.round((top * (1 - wy) + bottom * wy) * 255);
    }
  }
  return out;
}

/** Write a mask into an RGBA buffer as white pixels with alpha = mask (for canvas compositing). */
export function maskToRgba(mask: Float32Array, rgba: Uint8ClampedArray): Uint8ClampedArray {
  for (let i = 0; i < mask.length; i++) {
    const o = i * 4;
    rgba[o] = 255;
    rgba[o + 1] = 255;
    rgba[o + 2] = 255;
    rgba[o + 3] = Math.round(clamp01(mask[i] ?? 0) * 255);
  }
  return rgba;
}

/** Multiply an RGBA image's alpha by an 8-bit alpha plane of the same size. */
export function applyAlpha(rgba: Uint8ClampedArray, alpha: Uint8ClampedArray): void {
  for (let i = 0; i < alpha.length; i++) {
    const o = i * 4 + 3;
    rgba[o] = Math.round(((rgba[o] ?? 0) * (alpha[i] ?? 0)) / 255);
  }
}

/** Feather radius in mask pixels for a given mask short side (≈1.2% of it, ≥1). */
export function featherRadiusFor(size: MaskSize): number {
  return Math.max(1, Math.round(Math.min(size.width, size.height) * 0.012));
}

/** Full per-frame refinement: smooth → threshold → feather. */
export function refineFrameMask(
  conf: Float32Array,
  size: MaskSize,
  smoother: TemporalSmoother | null,
): Float32Array {
  const smoothed = smoother ? smoother.apply(conf) : conf;
  const refined = refineMask(smoothed);
  return featherMask(refined, size.width, size.height, featherRadiusFor(size));
}
