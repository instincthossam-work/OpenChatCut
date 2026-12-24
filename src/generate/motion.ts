import type { MediaAsset, TimelineState } from '../editor/types';

export type MotionKind = 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right';
export type MotionRatio = '16:9' | '9:16' | '1:1';

export interface SubmitMotionVideoArgs {
  /** /media/uploads/<name> still image from the media pool. */
  src: string;
  name?: string;
  durationSeconds?: number;
  motion?: MotionKind;
  ratio?: MotionRatio;
}

const newId = () => crypto.randomUUID?.() ?? `generated_${Date.now()}_${Math.random().toString(36).slice(2)}`;

/**
 * Free local motion video: the server renders a camera-move clip from a
 * still image with ffmpeg (POST /generate/motion-video). No provider call,
 * no spend. Returns a media-pool-ready video asset.
 */
export async function submitMotionVideo(
  args: SubmitMotionVideoArgs,
  state: TimelineState,
): Promise<MediaAsset> {
  const response = await fetch('/generate/motion-video', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      src: args.src,
      durationSeconds: args.durationSeconds ?? 5,
      motion: args.motion ?? 'zoom-in',
      ratio: args.ratio ?? '9:16',
    }),
  });
  const result = await response.json().catch(() => ({})) as {
    path?: string; durationSeconds?: number; error?: string;
  };
  if (!response.ok || !result.path) {
    throw new Error(result.error ?? `motion video failed (${response.status})`);
  }
  const seconds = result.durationSeconds ?? args.durationSeconds ?? 5;
  return {
    id: newId(),
    name: args.name?.trim() || 'Motion video',
    kind: 'video',
    src: result.path,
    durationInFrames: Math.max(1, Math.round(seconds * state.fps)),
  };
}
