import {
  MOTION_CROSSFADE_SECONDS, motionDraftTotal, type MotionSceneDraft,
} from './motion-scenes';

/**
 * Sidecar SRT for the local motion-video sequence, so the same captions
 * that get burned in can also be uploaded as a real subtitle track
 * (YouTube, players, another editor). Timing mirrors the burned ASS
 * track on the server exactly: a caption runs from its scene start
 * (plus half the crossfade, except the first scene) to the next scene
 * start plus half the crossfade, and the last caption ends with the
 * clip — so the SRT and the burned captions never disagree.
 */
export function srtTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const milli = ms % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:`
    + `${String(s).padStart(2, '0')},${String(milli).padStart(3, '0')}`;
}

/** Build the SRT text; null when no scene carries a caption. */
export function buildMotionSrt(
  scenes: MotionSceneDraft[], defaultSeconds: number,
): string | null {
  if (scenes.length === 0) return null;
  const durations = scenes.map((s) => s.seconds || defaultSeconds);
  const starts: number[] = [];
  let t = 0;
  durations.forEach((d, i) => {
    starts.push(t);
    t += d - (i < durations.length - 1 ? MOTION_CROSSFADE_SECONDS : 0);
  });
  const total = motionDraftTotal(scenes, defaultSeconds);
  const cues: string[] = [];
  scenes.forEach((scene, i) => {
    const text = scene.caption.split(/\r?\n/)
      .map((line) => line.trim()).filter(Boolean).join('\n');
    if (!text) return;
    const start = starts[i] + (i === 0 ? 0 : MOTION_CROSSFADE_SECONDS / 2);
    const end = i === scenes.length - 1
      ? total
      : starts[i + 1] + MOTION_CROSSFADE_SECONDS / 2;
    cues.push(`${cues.length + 1}\n${srtTime(start)} --> ${srtTime(end)}\n${text}`);
  });
  return cues.length > 0 ? `${cues.join('\n\n')}\n` : null;
}

/** True when at least one scene caption would land in the SRT. */
export function hasMotionCaptions(scenes: MotionSceneDraft[]): boolean {
  return scenes.some((s) => s.caption.trim().length > 0);
}
