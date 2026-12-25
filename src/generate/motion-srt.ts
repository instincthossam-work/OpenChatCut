import {
  MOTION_CROSSFADE_SECONDS, MOTION_MAX_TOTAL_SECONDS,
  MOTION_SCENE_MAX_SECONDS, MOTION_SCENE_MIN_SECONDS,
  motionDraftTotal, type MotionSceneDraft,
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

export interface MotionCaptionCue { start: number; end: number; text: string }

/** Caption cues with the burned-track timing; empty scenes keep their slot. */
export function motionCaptionCues(
  scenes: MotionSceneDraft[], defaultSeconds: number,
  crossfadeSeconds: number = MOTION_CROSSFADE_SECONDS,
): MotionCaptionCue[] {
  if (scenes.length === 0) return [];
  const durations = scenes.map((s) => s.seconds || defaultSeconds);
  const starts: number[] = [];
  let t = 0;
  durations.forEach((d, i) => {
    starts.push(t);
    t += d - (i < durations.length - 1 ? crossfadeSeconds : 0);
  });
  const total = motionDraftTotal(scenes, defaultSeconds, crossfadeSeconds);
  const cues: MotionCaptionCue[] = [];
  scenes.forEach((scene, i) => {
    const text = scene.caption.split(/\r?\n/)
      .map((line) => line.trim()).filter(Boolean).join('\n');
    if (!text) return;
    cues.push({
      start: starts[i] + (i === 0 ? 0 : crossfadeSeconds / 2),
      end: i === scenes.length - 1
        ? total
        : starts[i + 1] + crossfadeSeconds / 2,
      text,
    });
  });
  return cues;
}

/** Build the SRT text; null when no scene carries a caption. */
export function buildMotionSrt(
  scenes: MotionSceneDraft[], defaultSeconds: number,
  crossfadeSeconds: number = MOTION_CROSSFADE_SECONDS,
): string | null {
  const cues = motionCaptionCues(scenes, defaultSeconds, crossfadeSeconds);
  if (cues.length === 0) return null;
  return `${cues.map((cue, i) =>
    `${i + 1}\n${srtTime(cue.start)} --> ${srtTime(cue.end)}\n${cue.text}`).join('\n\n')}\n`;
}

export function vttTime(seconds: number): string {
  return srtTime(seconds).replace(',', '.');
}

/**
 * Build the WebVTT text (same cues/timing as the SRT) for web players
 * and platforms that prefer VTT; null when no scene carries a caption.
 * Cue text escapes &, <, > per spec — which also keeps a literal
 * "-->" in a caption from breaking the cue.
 */
export function buildMotionVtt(
  scenes: MotionSceneDraft[], defaultSeconds: number,
  crossfadeSeconds: number = MOTION_CROSSFADE_SECONDS,
): string | null {
  const cues = motionCaptionCues(scenes, defaultSeconds, crossfadeSeconds);
  if (cues.length === 0) return null;
  const escape = (text: string) => text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `WEBVTT\n\n${cues.map((cue, i) =>
    `${i + 1}\n${vttTime(cue.start)} --> ${vttTime(cue.end)}\n${escape(cue.text)}`).join('\n\n')}\n`;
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
 * Parse an SRT or WebVTT file (ours, YouTube's, another editor's).
 * Tolerant of BOM, CRLF, missing cue numbers/identifiers, dot or comma
 * milliseconds, cue settings after the end time and inline <i>/ASS
 * tags; WebVTT header/NOTE/STYLE/REGION blocks are skipped and HTML
 * entities decoded. Blocks without a valid timing line or text are
 * dropped, never guessed.
 */
export function parseMotionSrt(raw: string | null): MotionSrtCue[] {
  if (!raw) return [];
  const cues: MotionSrtCue[] = [];
  for (const block of raw.replace(/^\uFEFF/, '').split(/\r?\n\s*\r?\n/)) {
    if (cues.length >= MOTION_SRT_CUE_LIMIT) break;
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (/^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(lines[0] ?? '')) continue;
    const at = lines.findIndex((l) => l.includes('-->'));
    if (at < 0) continue;
    const [startRaw, endRaw] = lines[at].split('-->');
    const start = parseSrtTime(startRaw ?? '');
    // End may carry position settings after the timestamp (X1:.. Y1:..).
    const end = parseSrtTime((endRaw ?? '').trim().split(/\s+/)[0] ?? '');
    if (start === null || end === null || end <= start) continue;
    const text = lines.slice(at + 1).join('\n')
      .replace(/\{[^}]*\}/g, '').replace(/<[^>]*>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
      .split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
    if (text) cues.push({ start, end, text });
  }
  return cues.sort((a, b) => a.start - b.start);
}

export interface MotionSrtImport {
  scenes: MotionSceneDraft[];
  appliedCues: number;
  skippedCues: number;
  /** True only when scene durations were re-derived from cue timing. */
  durationsFitted: boolean;
}


/**
 * Re-derive scene durations from cue timing (opt-in): cues are split
 * over the scenes as evenly as possible by count, each scene starts
 * half a crossfade before its first cue (so the burned caption starts
 * exactly when that cue does) and the last scene ends with the last
 * cue. The first scene keeps any lead-in before the first cue.
 * Re-importing our own export therefore restores the original
 * durations. Null when there are fewer cues than scenes or a derived
 * duration would leave the per-scene (1–30s) / whole-clip (120s)
 * limits — the caller then falls back to timing-only import and says so.
 */
function fitDurationsToCues(
  scenes: MotionSceneDraft[], cues: MotionSrtCue[],
  crossfadeSeconds: number = MOTION_CROSSFADE_SECONDS,
): MotionSrtImport | null {
  const n = scenes.length;
  if (cues.length < n) return null;
  const groups: MotionSrtCue[][] = [];
  let at = 0;
  for (let i = 0; i < n; i += 1) {
    const size = Math.floor(cues.length / n) + (i < cues.length % n ? 1 : 0);
    groups.push(cues.slice(at, at + size));
    at += size;
  }
  const starts = groups.map((g, i) => (i === 0 ? 0 : g[0].start - crossfadeSeconds / 2));
  const end = cues[cues.length - 1].end;
  const durations = starts.map((start, i) => {
    const raw = i === n - 1
      ? end - start
      : starts[i + 1] - start + crossfadeSeconds;
    return Math.round(raw * 10) / 10;
  });
  // Tenths for a readable UI, with rounding drift corrected on the
  // longest scene so the clip still ends exactly with the last cue.
  const drift = Math.round(
    (end + (n - 1) * crossfadeSeconds
      - durations.reduce((a, d) => a + d, 0)) * 10) / 10;
  if (drift !== 0) {
    const at = durations.indexOf(Math.max(...durations));
    durations[at] = Math.round((durations[at] + drift) * 10) / 10;
  }
  if (durations.some((d) => d < MOTION_SCENE_MIN_SECONDS || d > MOTION_SCENE_MAX_SECONDS)) return null;
  const total = durations.reduce((a, d) => a + d, 0) - (n - 1) * crossfadeSeconds;
  if (total > MOTION_MAX_TOTAL_SECONDS) return null;
  return {
    scenes: scenes.map((scene, i) => ({
      ...scene,
      seconds: durations[i],
      caption: groups[i].map((c) => c.text).join('\n').slice(0, MOTION_CAPTION_MAX_CHARS),
    })),
    appliedCues: cues.length,
    skippedCues: 0,
    durationsFitted: true,
  };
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
  options?: { fitDurations?: boolean; crossfadeSeconds?: number },
): MotionSrtImport | null {
  const crossfadeSeconds = options?.crossfadeSeconds ?? MOTION_CROSSFADE_SECONDS;
  const cues = parseMotionSrt(raw);
  if (scenes.length === 0 || cues.length === 0) return null;
  if (options?.fitDurations) {
    const fitted = fitDurationsToCues(scenes, cues, crossfadeSeconds);
    if (fitted) return fitted;
    // Cannot fit: fall through to timing-only import; durationsFitted
    // stays false so the UI can say the durations were not changed.
  }
  const texts = scenes.map(() => [] as string[]);
  let applied = 0;
  let skipped = 0;
  const durations = scenes.map((s) => s.seconds || defaultSeconds);
  const starts: number[] = [];
  let t = 0;
  durations.forEach((d, i) => {
    starts.push(t);
    t += d - (i < durations.length - 1 ? crossfadeSeconds : 0);
  });
  const total = motionDraftTotal(scenes, defaultSeconds, crossfadeSeconds);
  for (const cue of cues) {
    if (cue.start >= total) { skipped += 1; continue; }
    let at = scenes.length - 1;
    for (let i = 0; i < scenes.length - 1; i += 1) {
      if (cue.start < starts[i + 1] + crossfadeSeconds / 2) { at = i; break; }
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
    durationsFitted: false,
  };
}
