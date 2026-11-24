/**
 * Video background removal → WebM (VP9, VP8 fallback) with real alpha.
 *
 * Streams frames through mediabunny's Conversion: each decoded frame is
 * drawn once at ≤256 px for the segmenter, the mask is smoothed/feathered at
 * that size, then upscaled by the canvas (bilinear) as a `destination-in`
 * matte over the full frame. Only the current frame and one mask history
 * buffer live in memory; audio is carried over (re-encoded to Opus if needed).
 */
import {
  ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Output, QUALITY_HIGH, UrlSource,
  WebMOutputFormat, getFirstEncodableVideoCodec, type VideoSample,
} from 'mediabunny';
import { createTemporalSmoother, maskToRgba, refineFrameMask } from './maskMath';
import { maskForSize, type PersonSegmenter } from './personSegmenter';
import { planVideoRemoval, throwIfRemovalCancelled, type VideoRemovalPlan } from './removalPlan';

export interface VideoRemovalOptions {
  frameRate: number;
  signal: AbortSignal;
  segmenter: PersonSegmenter;
  onPlan?: (plan: VideoRemovalPlan) => void;
  onFrame?: (framesDone: number, totalFrames: number) => void;
  maxOutputEdge?: number;
}

export interface VideoRemovalResult {
  blob: Blob;
  plan: VideoRemovalPlan;
  codec: 'vp9' | 'vp8';
  framesProcessed: number;
  hasAudio: boolean;
}

function canvas2d(width: number, height: number, readback = false): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: readback });
  if (!ctx) throw new Error('2D canvas unavailable');
  return { canvas, ctx };
}

async function sourceFor(src: string, signal: AbortSignal): Promise<BlobSource | UrlSource> {
  // blob: URLs do not honour Range requests reliably; local blobs are already in memory anyway.
  if (src.startsWith('blob:') || src.startsWith('data:')) {
    const response = await fetch(src, { signal });
    return new BlobSource(await response.blob());
  }
  return new UrlSource(src);
}

export async function removeVideoBackground(src: string, options: VideoRemovalOptions): Promise<VideoRemovalResult> {
  const { signal, segmenter } = options;
  throwIfRemovalCancelled(signal);
  const input = new Input({ source: await sourceFor(src, signal), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('source has no video track');
    const plan = planVideoRemoval({
      width: await track.getDisplayWidth(),
      height: await track.getDisplayHeight(),
      durationSeconds: await input.computeDuration(),
      frameRate: options.frameRate,
      maxOutputEdge: options.maxOutputEdge,
    });
    options.onPlan?.(plan);
    const codec = await getFirstEncodableVideoCodec(['vp9', 'vp8'], {
      width: plan.output.width, height: plan.output.height, quality: QUALITY_HIGH,
    });
    if (codec !== 'vp9' && codec !== 'vp8') throw new Error('this browser cannot encode VP9/VP8 WebM');
    throwIfRemovalCancelled(signal);

    const { inference, output: out } = plan;
    const infer = canvas2d(inference.width, inference.height, true);
    const matte = canvas2d(inference.width, inference.height);
    const frame = canvas2d(out.width, out.height);
    const matteImage = matte.ctx.createImageData(inference.width, inference.height);
    const smoother = createTemporalSmoother();
    let lastMask: Float32Array | null = null;
    let framesDone = 0;

    const process = (sample: VideoSample): HTMLCanvasElement => {
      throwIfRemovalCancelled(signal);
      sample.draw(infer.ctx, 0, 0, inference.width, inference.height);
      const raw = segmenter.segment(infer.canvas);
      // A failed frame reuses the previous matte instead of flashing to empty.
      const conf = raw ? maskForSize(raw, inference.width, inference.height) : lastMask;
      const mask = conf ? refineFrameMask(conf, inference, smoother) : new Float32Array(inference.width * inference.height);
      if (raw) lastMask = conf;
      maskToRgba(mask, matteImage.data);
      matte.ctx.putImageData(matteImage, 0, 0);
      const ctx = frame.ctx;
      ctx.globalCompositeOperation = 'copy';
      sample.draw(ctx, 0, 0, out.width, out.height);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(matte.canvas, 0, 0, out.width, out.height);
      ctx.globalCompositeOperation = 'source-over';
      framesDone += 1;
      options.onFrame?.(framesDone, Math.max(plan.totalFrames, framesDone));
      return frame.canvas;
    };

    const target = new BufferTarget();
    const output = new Output({ format: new WebMOutputFormat(), target });
    const conversion = await Conversion.init({
      input,
      output,
      video: {
        codec,
        alpha: 'keep',
        frameRate: plan.frameRate,
        forceTranscode: true,
        quality: QUALITY_HIGH,
        keyFrameInterval: 2,
        process,
        processedWidth: out.width,
        processedHeight: out.height,
      },
      audio: { codec: 'opus' },
      showWarnings: false,
    });
    if (!conversion.isValid) {
      const reasons = conversion.discardedTracks.map((entry) => `${entry.track.type}: ${entry.reason}`).join(', ');
      throw new Error(`cannot convert this video (${reasons || 'no usable tracks'})`);
    }
    const hasAudio = conversion.utilizedTracks.some((entry) => entry.type === 'audio');
    const onAbort = () => { void conversion.cancel(); };
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      await conversion.execute();
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
    throwIfRemovalCancelled(signal);
    if (!target.buffer) throw new Error('encoder produced no output');
    return { blob: new Blob([target.buffer], { type: 'video/webm' }), plan, codec, framesProcessed: framesDone, hasAudio };
  } finally {
    input.dispose();
  }
}
