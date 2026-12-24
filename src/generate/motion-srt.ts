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

export interface MotionSrtCue { start: number; end: number; text: string }

export const MOTION_SRT_FILE_MAX_BYTES = 1024 * 1024;
const MOTION_SRT_CUE_LIMIT = 1000;
const MOTION_CAPTION_MAX_CHARS = 280;

function parseSrtTime(raw: string): number | null {
  const parts = raw.trim().split(':');
  if (parts.length < 2 || parts.length > 3) return null;
  const secParts = parts[parts.length - 1].split(/[,.]/);
  if (secParts.length !== 2) return null;
  const nums = [...parts.slice(0, -1), secParts[0]].map(Number);
  if (nums.some((n) => !Number.isInteger(n) || n < 0)) return null;
  const ms = Number(secParts[1].padEnd(3, '0').slice(0, 3));
  if (!Number.isInteger(ms)) return null;
  const [h, m, s] = nums.length === 3 ? nums : [0, nums[0], nums[1]];
  if (m > 59 || s > 59) return null;
  return h * 3600 + m * 60 + s + ms / 1000;
}

/**
 * Parse an SRT file (ours, YouTube's, another editor's). Tolerant of BOM,
 * CRLF, missing cue numbers, dot milliseconds and inline <i>/ASS tags;
 * blocks without a valid timing line or text are dropped, never guessed.
 */
export function parseMotionSrt(raw: string | null): MotionSrtCue[] {
  if (!raw) return [];
  const cues: MotionSrtCue[] = [];
  for (const block of raw.replace(/^\uFEFF/, '').split(/\r?\n\s*\r?\n/)) {
    if (cues.length >= MOTION_SRT_CUE_LIMIT) break;
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const [startRaw, endRaw] = lines[at].split('-->');
    const start = parseSrtTime(startRaw ?? '');
    // End may carry position settings after the timestamp (X1:.. Y1:..).
    const end = parseSrtTime((endRaw ?? '').trim().split(/\s+/)[0] ?? '');
    if (start === null || end === null || end <= start) continue;
    const text = lines.slice(at + 1).join('\n')
      .replace(/\{[^}]*\}/g, '').replace(/<[^>]*>/g, '')
      .split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
    if (text) cues.push({ start, end, text });
  }
  return cues.sort((a, b) => a.start - b.start);
}

export interface MotionSrtImport {
  scenes: MotionSceneDraft[];
  appliedCues: number;
  skippedCues: number;
}

/**
 * Spread an imported SRT over the scenes, replacing current captions
 * (durations untouched). Each cue lands on the scene whose
 * burned-caption window contains its start — timing is what an SRT
 * carries (order-only spreading is the script box's job) — so
 * re-importing our own export restores captions exactly, including an
 * uncaptioned middle scene. Several cues in one scene join as lines;
 * cues starting past the clip end are skipped and counted, never
 * silently squeezed in. Null when nothing valid to apply.
 */
export function applyMotionSrt(
  scenes: MotionSceneDraft[], defaultSeconds: number, raw: string | null,
): MotionSrtImport | null {
  const cues = parseMotionSrt(raw);
  if (scenes.length === 0 || cues.length === 0) return null;
  const texts = scenes.map(() => [] as string[]);
  let applied = 0;
  let skipped = 0;
  const durations = scenes.map((s) => s.seconds || defaultSeconds);
  const starts: number[] = [];
  let t = 0;
  durations.forEach((d, i) => {
    starts.push(t);
    t += d - (i < durations.length - 1 ? MOTION_CROSSFADE_SECONDS : 0);
  });
  const total = motionDraftTotal(scenes, defaultSeconds);
  for (const cue of cues) {
    if (cue.start >= total) { skipped += 1; continue; }
    let at = scenes.length - 1;
    for (let i = 0; i < scenes.length - 1; i += 1) {
      if (cue.start < starts[i + 1] + MOTION_CROSSFADE_SECONDS / 2) { at = i; break; }
    }
    texts[at].push(cue.text);
    applied += 1;
  }
  if (applied === 0) return null;
  return {
    scenes: scenes.map((s, i) => ({
      ...s, caption: texts[i].join('\n').slice(0, MOTION_CAPTION_MAX_CHARS),
    })),
    appliedCues: applied,
    skippedCues: skipped,
  };
}
