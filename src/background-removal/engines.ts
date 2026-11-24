/**
 * Background-removal engine selection.
 *
 * - `mediapipe` (default): the offline selfie segmenter bundled under
 *   /mediapipe (Apache-2.0 model, already shipped for visual geometry). CPU
 *   XNNPACK at ≤256 px works on an i7-7820HQ / HD 630 without WebGPU.
 * - `video-matting`: optional higher-quality seam for `@remotion/video-matting`
 *   (MIT; modnet model Apache-2.0). It is NOT installed: it needs WebGPU plus
 *   VP9-alpha WebCodecs encode (unverified on HD 630) and a ~26 MB model
 *   download, so it is reported unavailable. To enable it, install the package,
 *   implement `probeVideoMatting` with its `canUseVideoMatting()`, and route
 *   `separateVideoLayers()` output through the same commit path.
 *
 * `@imgly/background-removal` is deliberately never used (AGPL).
 */

export type BackgroundRemovalEngineId = 'mediapipe' | 'video-matting';

export interface EngineAvailability {
  id: BackgroundRemovalEngineId;
  available: boolean;
  reason?: string;
}

export type VideoMattingProbe = () => Promise<EngineAvailability>;

const notInstalled: VideoMattingProbe = async () => ({
  id: 'video-matting',
  available: false,
  reason: '@remotion/video-matting is not installed (needs WebGPU; unverified on Intel HD 630)',
});

let probeVideoMatting: VideoMattingProbe = notInstalled;

/** Seam for a future `canUseVideoMatting()` probe (and for verification). */
export function __setVideoMattingProbe(probe: VideoMattingProbe | null): void {
  probeVideoMatting = probe ?? notInstalled;
}

export interface EngineChoice {
  engine: BackgroundRemovalEngineId;
  /** Why a requested higher-quality engine was not used. */
  fallbackReason?: string;
}

/**
 * Pick the engine. `video-matting` is only chosen when explicitly preferred
 * and its probe reports support; otherwise MediaPipe. Only MediaPipe has a
 * runner today, so an available matting probe still needs its runner wired.
 */
export async function chooseBackgroundRemovalEngine(
  preferred: BackgroundRemovalEngineId | 'auto' = 'auto',
): Promise<EngineChoice> {
  if (preferred !== 'video-matting') return { engine: 'mediapipe' };
  const availability = await probeVideoMatting().catch((error: unknown): EngineAvailability => ({
    id: 'video-matting', available: false, reason: error instanceof Error ? error.message : String(error),
  }));
  if (availability.available) {
    return { engine: 'mediapipe', fallbackReason: 'video-matting runner is not wired yet' };
  }
  return { engine: 'mediapipe', fallbackReason: availability.reason ?? 'video-matting unavailable' };
}
