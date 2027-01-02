// "No frame found at position N" from <OffthreadVideo> (the Rust/FFmpeg
// compositor that feeds video frames to every Windows server render — see
// video-decoder.mjs) is not a property of the source file. N is the requested
// time in the stream's time base: 5647 = round((11/30 s + 1 ms) × 15360), source
// frame 11 of a 30 fps libx264 mp4 asked for with serverVideoDecoder.ts's 1 ms
// tolerance. The compositor throws it only when its frame cache for that source
// is EMPTY after decoding (its lookup accepts any cached frame), which happens
// once its per-thread cache budget is smaller than one decoded frame:
// get_frame() prunes the cache to that budget every 5th frame it decodes, so a
// decode run of 5k frames (a fresh stream asked for frame 1, 6, 11, … decodes
// it plus 3 frames past it) evicts the frame it is about to return.
// The budget collapses on its own: whenever free RAM reads below 100 MB the
// compositor halves it after the frame request, with no floor and no recovery
// (long_running_process.rs emergency_memory_free_up) — a few frames of memory
// pressure (an 8 GB Windows machine running the app, headless tabs at
// 1080×1920 and the compositor's own cache of up to half the free RAM) leave it
// below one 1080p frame for the rest of that render.
//
// The budget lives in one compositor process, and each renderMedia call starts
// its own, so the frame-cache miss gets one fresh retry: one tab and one
// compositor thread (the least memory pressure, and the whole budget on one
// thread) with Remotion's default budget. CC_RENDER_OFFTHREAD_CACHE_BYTES sets
// the first attempt's budget (tuning for low-RAM machines, and how the verify
// reproduces the collapsed state); the retry never inherits it, since a small
// budget is exactly what failed.
//
// Keep this module dependency-free (bare `node` runs its verify).

const FRAME_MISS = /No frame found at position -?\d+/;

export const OFFTHREAD_CACHE_ENV = 'CC_RENDER_OFFTHREAD_CACHE_BYTES';
/** Advisory floor: one decoded 1080p frame is ~8 MB (4K ~33 MB), and a
 *  budget below a frame is exactly the collapsed state above — the
 *  compositor evicts the frame it is about to return. server:check warns
 *  below this; the runtime still honours any positive value. */
export const MIN_RECOMMENDED_OFFTHREAD_CACHE_BYTES = 16 * 1024 * 1024;

/** True for the compositor's empty-frame-cache failure, however Remotion wraps it. */
export function isCompositorFrameMiss(error) {
  if (!error) return false;
  const text = typeof error === 'object'
    ? `${error.message ?? ''}\n${error.stack ?? ''}`
    : String(error);
  return FRAME_MISS.test(text);
}

/**
 * The CC_RENDER_OFFTHREAD_CACHE_BYTES override as server:check reports
 * it: same effective budget resolveOffthreadVideoCacheBytes returns
 * (null = Remotion's default), plus whether the set value was blank or
 * invalid ('256MB' — silently the default). Never throws.
 */
export function resolveOffthreadCacheEnv(override = process.env.CC_RENDER_OFFTHREAD_CACHE_BYTES) {
  const effective = resolveOffthreadVideoCacheBytes(override);
  if (override === undefined) {
    return { envName: OFFTHREAD_CACHE_ENV, state: 'unset', requested: null, effective };
  }
  if (typeof override !== 'string' || override.trim() === '') {
    return { envName: OFFTHREAD_CACHE_ENV, state: 'blank', requested: override ?? null, effective };
  }
  if (effective === null) {
    return { envName: OFFTHREAD_CACHE_ENV, state: 'invalid', requested: override, effective };
  }
  return { envName: OFFTHREAD_CACHE_ENV, state: 'valid', requested: override, effective };
}

/** CC_RENDER_OFFTHREAD_CACHE_BYTES as Remotion's offthreadVideoCacheSizeInBytes, or null (its default). */
export function resolveOffthreadVideoCacheBytes(override = process.env.CC_RENDER_OFFTHREAD_CACHE_BYTES) {
  const raw = typeof override === 'string' ? override.trim() : '';
  if (!/^\d+$/.test(raw)) return null;
  const bytes = Number(raw);
  return Number.isSafeInteger(bytes) && bytes > 0 ? bytes : null;
}

/** The renderMedia options of the one retry after a frame-cache miss. */
export function compositorFrameRetryOptions(options) {
  return { ...options, concurrency: 1, offthreadVideoThreads: 1, offthreadVideoCacheSizeInBytes: null };
}

/**
 * Wrap one render attempt so a compositor frame-cache miss is retried once in a
 * fresh compositor. Any other failure, a cancelled render, or a second miss
 * propagates unchanged.
 * @template T
 * @param {(options: object) => Promise<T>} render
 * @param {{ signal?: AbortSignal, cleanup?: () => Promise<void>, onRetry?: (error: unknown) => void }} [hooks]
 * @returns {(options: object) => Promise<T>}
 */
export function withCompositorFrameRetry(render, { signal, cleanup = async () => {}, onRetry = () => {} } = {}) {
  return async (options) => {
    try {
      return await render(options);
    } catch (error) {
      if (signal?.aborted || !isCompositorFrameMiss(error)) throw error;
      await cleanup();
      signal?.throwIfAborted();
      onRetry(error);
      return render(compositorFrameRetryOptions(options));
    }
  };
}
