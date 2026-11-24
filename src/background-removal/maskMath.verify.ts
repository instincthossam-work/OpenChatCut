// Pure mask math for background removal: sizing, threshold, feather, upscale, temporal smoothing.
// npx tsx src/background-removal/maskMath.verify.ts
import assert from 'node:assert/strict';
import {
  applyAlpha, createTemporalSmoother, featherMask, featherRadiusFor, maskToRgba, outputSize,
  refineFrameMask, refineMask, segmentationSize, upscaleMask,
} from './maskMath';

const close = (actual: number, expected: number, eps = 1e-4, label = '') =>
  assert.ok(Math.abs(actual - expected) <= eps, `${label} expected ${expected}, got ${actual}`);

// 1. Segmentation input: short side ≤ 256, never upscaled, aspect kept.
assert.deepEqual(segmentationSize(1920, 1080), { width: 455, height: 256 });
assert.deepEqual(segmentationSize(1080, 1920), { width: 256, height: 455 });
assert.deepEqual(segmentationSize(200, 120), { width: 200, height: 120 }, 'small sources are not upscaled');
assert.deepEqual(segmentationSize(0, Number.NaN), { width: 2, height: 2 }, 'degenerate sizes clamp to ≥2 px');

// 2. Output: long edge ≤ cap and even dimensions for 4:2:0 encoders.
assert.deepEqual(outputSize(3840, 2160), { width: 1920, height: 1080 });
assert.deepEqual(outputSize(1281, 721), { width: 1282, height: 722 }, 'odd sizes round to even');
const portrait = outputSize(2160, 3840, 1280);
assert.equal(portrait.height, 1280);
assert.equal(portrait.width % 2, 0);

// 3. Soft threshold: below LO → 0, above HI → 1, midpoint → 0.5, monotone.
const refined = refineMask(Float32Array.from([0, 0.2, 0.35, 0.5, 0.65, 0.9, 1]));
assert.deepEqual(Array.from(refined.slice(0, 3)), [0, 0, 0]);
close(refined[3]!, 0.5, 1e-6, 'midpoint');
assert.deepEqual(Array.from(refined.slice(4)), [1, 1, 1]);
for (let i = 1; i < refined.length; i++) assert.ok(refined[i]! >= refined[i - 1]!, 'threshold is monotone');

// 4. Feather: preserves a constant mask, softens a hard edge symmetrically, keeps 0..1.
const flat = new Float32Array(16 * 8).fill(1);
assert.ok(featherMask(flat, 16, 8, 3).every((v) => Math.abs(v - 1) < 1e-5), 'constant mask unchanged');
assert.equal(featherMask(flat, 16, 8, 0), flat, 'radius 0 is a no-op');
const edge = new Float32Array(20 * 4);
for (let y = 0; y < 4; y++) for (let x = 10; x < 20; x++) edge[y * 20 + x] = 1;
const soft = featherMask(edge, 20, 4, 2);
assert.ok(soft[9]! > 0 && soft[9]! < 0.5 && soft[10]! > 0.5 && soft[10]! < 1, 'edge pixels become partial');
close(soft[9]! + soft[10]!, 1, 1e-4, 'edge is symmetric');
assert.equal(soft[0], 0, 'far background stays 0');
close(soft[19]!, 1, 1e-6, 'far foreground stays 1');
assert.equal(featherRadiusFor({ width: 455, height: 256 }), 3);
assert.equal(featherRadiusFor({ width: 20, height: 10 }), 1);

// 5. Upscale: corners keep their values, constant masks stay constant, edges interpolate.
const tiny = Float32Array.from([0, 1, 0, 1]); // 2×2: left column 0, right column 1
const big = upscaleMask(tiny, 2, 2, 8, 4);
assert.equal(big.length, 32);
assert.equal(big[0], 0);
assert.equal(big[7], 255);
assert.ok(big[3]! > 0 && big[3]! < 255, 'interior is interpolated');
for (let x = 1; x < 8; x++) assert.ok(big[x]! >= big[x - 1]!, 'upscale is monotone across the edge');
assert.ok(upscaleMask(new Float32Array(4).fill(1), 2, 2, 5, 3).every((v) => v === 255));

// 6. Alpha helpers: white matte RGBA, alpha multiplication.
const rgba = maskToRgba(Float32Array.from([0, 0.5, 1.2]), new Uint8ClampedArray(12));
assert.deepEqual(Array.from(rgba), [255, 255, 255, 0, 255, 255, 255, 128, 255, 255, 255, 255]);
const pixels = Uint8ClampedArray.from([10, 20, 30, 255, 10, 20, 30, 128]);
applyAlpha(pixels, Uint8ClampedArray.from([128, 0]));
assert.deepEqual(Array.from(pixels), [10, 20, 30, 128, 10, 20, 30, 0], 'color untouched, alpha multiplied');

// 7. Temporal smoothing: damps flicker, follows real motion, restarts on size change.
const smoother = createTemporalSmoother(0.6, 0.3);
const first = smoother.apply(Float32Array.from([0.5, 0.0]));
assert.deepEqual(Array.from(first), [0.5, 0], 'first frame passes through');
const flicker = smoother.apply(Float32Array.from([0.6, 1.0]));
// pixel 0: |Δ|=0.1 → k = 0.6·(1-0.1/0.3)=0.4 → 0.6 + (0.5-0.6)·0.4 = 0.56 (damped)
close(flicker[0]!, 0.56, 1e-5, 'flicker damped');
// pixel 1: |Δ|=1 ≥ gate → k=0 → follows the new frame immediately (no ghosting)
close(flicker[1]!, 1, 1e-6, 'motion passes through');
const steady = createTemporalSmoother();
let value = 0;
for (let i = 0; i < 20; i++) value = steady.apply(Float32Array.from([i % 2 ? 0.55 : 0.45]))[0]!;
assert.ok(Math.abs(value - 0.5) < 0.05, `alternating ±0.05 flicker collapses toward 0.5 (got ${value})`);
const resized = smoother.apply(Float32Array.from([0.2, 0.2, 0.2]));
assert.deepEqual(Array.from(resized).map((v) => Number(v.toFixed(3))), [0.2, 0.2, 0.2], 'size change resets history');
smoother.reset();
close(smoother.apply(Float32Array.from([0.9, 0.9, 0.9]))[0]!, 0.9, 1e-6, 'reset forgets history');

// 8. Full per-frame refinement stays within 0..1 and does not mutate the smoother state with the threshold.
const frameSmoother = createTemporalSmoother();
const conf = new Float32Array(32 * 16);
for (let i = 0; i < conf.length; i++) conf[i] = (i % 32) / 31;
const frame = refineFrameMask(conf, { width: 32, height: 16 }, frameSmoother);
assert.ok(frame.every((v) => v >= 0 && v <= 1));
const again = frameSmoother.apply(conf);
close(again[5]!, conf[5]!, 1e-6, 'smoother keeps raw confidence, not thresholded values');

console.log('background-removal mask math checks passed');
