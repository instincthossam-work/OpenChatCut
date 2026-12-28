import type { MotionKind, MotionTransitionSpeed } from './motion';

/**
 * One scene instance in the local motion-video sequence. Scenes are
 * instances, not images: the same pool image can appear several times
 * with different captions/motion/duration, and order is explicit.
 */
export interface MotionSceneDraft {
  id: string;
  src: string;
  name: string;
  caption: string;
  /** '' = inherit the request-wide motion. */
  motion: MotionKind | '';
  /** '' = inherit the request-wide per-scene duration. */
  seconds: number | '';
}

export const MOTION_SCENE_LIMIT = 12;
export const MOTION_SCENE_MIN_SECONDS = 1;
export const MOTION_SCENE_MAX_SECONDS = 30;
export const MOTION_CROSSFADE_SECONDS = 0.5;
/** Overlap seconds per transition speed; all stay under the 1s scene minimum. */
export const MOTION_TRANSITION_SPEED_SECONDS: Record<MotionTransitionSpeed, number> = {
  fast: 0.2, normal: MOTION_CROSSFADE_SECONDS, slow: 0.8,
};
export function motionCrossfadeSeconds(speed?: MotionTransitionSpeed): number {
  return MOTION_TRANSITION_SPEED_SECONDS[speed ?? 'normal'];
}
export const MOTION_MAX_TOTAL_SECONDS = 120;

export function addScene(
  scenes: MotionSceneDraft[], src: string, name: string, makeId: () => string,
): MotionSceneDraft[] {
  if (scenes.length >= MOTION_SCENE_LIMIT) return scenes;
  return [...scenes, { id: makeId(), src, name, caption: '', motion: '', seconds: '' }];
}

export function removeScene(scenes: MotionSceneDraft[], id: string): MotionSceneDraft[] {
  return scenes.filter((s) => s.id !== id);
}

/**
 * Two-step scene deletion (same pattern as the media pool): the first
 * click on a scene's delete button only arms confirmation for that
 * scene; clicking the same scene again deletes it. Clicking a
 * different scene's delete button moves the confirmation there
 * instead of deleting anything, so a stray click never loses a
 * captioned scene. Undo still covers a confirmed delete.
 */
export function nextSceneDeleteConfirm(
  armedId: string | null, clickedId: string,
): { armedId: string | null; shouldDelete: boolean } {
  return armedId === clickedId
    ? { armedId: null, shouldDelete: true }
    : { armedId: clickedId, shouldDelete: false };
}

export function duplicateScene(
  scenes: MotionSceneDraft[], id: string, makeId: () => string,
): MotionSceneDraft[] {
  const at = scenes.findIndex((s) => s.id === id);
  if (at < 0 || scenes.length >= MOTION_SCENE_LIMIT) return scenes;
  const copy = { ...scenes[at], id: makeId() };
  return [...scenes.slice(0, at + 1), copy, ...scenes.slice(at + 1)];
}

export function moveScene(
  scenes: MotionSceneDraft[], id: string, direction: -1 | 1,
): MotionSceneDraft[] {
  const at = scenes.findIndex((s) => s.id === id);
  const to = at + direction;
  if (at < 0 || to < 0 || to >= scenes.length) return scenes;
  const next = [...scenes];
  [next[at], next[to]] = [next[to], next[at]];
  return next;
}

export function updateScene(
  scenes: MotionSceneDraft[], id: string, patch: Partial<Omit<MotionSceneDraft, 'id'>>,
): MotionSceneDraft[] {
  return scenes.map((s) => (s.id === id ? { ...s, ...patch } : s));
}

/** Paste a script (one line per scene, or sentences) over the scenes in order. */
export function distributeScript(
  scenes: MotionSceneDraft[], script: string,
): MotionSceneDraft[] {
  const lines = script.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const parts = lines.length > 1 ? lines
    : (lines[0] ?? '').split(/(?<=[.؟!؛])\s+/).map((l) => l.trim()).filter(Boolean);
  if (parts.length === 0) return scenes;
  return scenes.map((s, i) => (parts[i] ? { ...s, caption: parts[i].slice(0, 280) } : s));
}

export function motionDraftTotal(
  scenes: MotionSceneDraft[], defaultSeconds: number,
  crossfadeSeconds: number = MOTION_CROSSFADE_SECONDS,
): number {
  if (scenes.length === 0) return 0;
  const sum = scenes.reduce((acc, s) => acc + (s.seconds || defaultSeconds), 0);
  return sum - (scenes.length - 1) * crossfadeSeconds;
}

/**
 * Fit scene durations to a voice track so the clip ends with the audio
 * instead of trimming/padding it. Longer captions (more spoken words)
 * get proportionally more time; scenes without a caption get a small
 * floor weight. Returns new drafts, or null when the audio cannot fit
 * the per-scene (1–30s) / whole-clip (120s) limits.
 */
export function fitScenesToAudio(
  scenes: MotionSceneDraft[], audioSeconds: number,
  crossfadeSeconds: number = MOTION_CROSSFADE_SECONDS,
): MotionSceneDraft[] | null {
  const n = scenes.length;
  if (n === 0 || !Number.isFinite(audioSeconds) || audioSeconds <= 0) return null;
  if (audioSeconds > MOTION_MAX_TOTAL_SECONDS) return null;
  // Scene durations overlap by the crossfade, so they must sum to more
  // than the audible length.
  const target = audioSeconds + (n - 1) * crossfadeSeconds;
  if (target < n * MOTION_SCENE_MIN_SECONDS || target > n * MOTION_SCENE_MAX_SECONDS) return null;

  const weights = scenes.map((s) => Math.max(8, s.caption.trim().length));
  const durations = new Array<number>(n).fill(0);
  let remaining = target;
  let open = weights.map((_, i) => i);
  // Water-filling: share proportionally, pin scenes that hit a bound,
  // then redistribute what is left among the rest.
  while (open.length > 0) {
    const weightSum = open.reduce((acc, i) => acc + weights[i], 0);
    const pinned = open.filter((i) => {
      const share = (remaining * weights[i]) / weightSum;
      return share < MOTION_SCENE_MIN_SECONDS || share > MOTION_SCENE_MAX_SECONDS;
    });
    if (pinned.length === 0) {
      for (const i of open) durations[i] = (remaining * weights[i]) / weightSum;
      break;
    }
    for (const i of pinned) {
      const share = (remaining * weights[i]) / weightSum;
      durations[i] = share < MOTION_SCENE_MIN_SECONDS
        ? MOTION_SCENE_MIN_SECONDS : MOTION_SCENE_MAX_SECONDS;
      remaining -= durations[i];
    }
    open = open.filter((i) => !pinned.includes(i));
    if (remaining < open.length * MOTION_SCENE_MIN_SECONDS
      || remaining > open.length * MOTION_SCENE_MAX_SECONDS) return null;
  }

  // Round to tenths for a readable UI, then fix the drift on the longest
  // scene that stays inside the bounds.
  const rounded = durations.map((d) => Math.round(d * 10) / 10);
  let drift = Math.round((target - rounded.reduce((a, d) => a + d, 0)) * 10) / 10;
  const order = rounded.map((_, i) => i).sort((a, b) => rounded[b] - rounded[a]);
  for (const i of order) {
    if (drift === 0) break;
    const adjusted = Math.round((rounded[i] + drift) * 10) / 10;
    if (adjusted >= MOTION_SCENE_MIN_SECONDS && adjusted <= MOTION_SCENE_MAX_SECONDS) {
      rounded[i] = adjusted;
      drift = 0;
    }
  }
  if (drift !== 0) return null;
  return scenes.map((s, i) => ({ ...s, seconds: rounded[i] }));
}

/**
 * Undo/redo snapshot for a bulk scene rewrite (script distribution,
 * audio-duration fit, SRT import, scene deletion). Identity-checked: undo only applies
 * while the scenes are exactly the rewrite's result, and redo only
 * while they are exactly the restored original — any manual edit in
 * between makes both no-ops, so undo never clobbers later work.
 */
export type MotionBulkKind = 'script' | 'audio-fit' | 'srt' | 'scene-delete';
export interface MotionBulkUndo {
  kind: MotionBulkKind;
  before: MotionSceneDraft[];
  after: MotionSceneDraft[];
}

function sameScenes(a: MotionSceneDraft[], b: MotionSceneDraft[]): boolean {
  return a.length === b.length && a.every((s, i) => {
    const o = b[i];
    return s.id === o.id && s.src === o.src && s.name === o.name
      && s.caption === o.caption && s.motion === o.motion && s.seconds === o.seconds;
  });
}

/** Null when the rewrite changed nothing (no undo button to offer). */
export function createMotionBulkUndo(
  kind: MotionBulkKind, before: MotionSceneDraft[], after: MotionSceneDraft[],
): MotionBulkUndo | null {
  if (before === after || sameScenes(before, after)) return null;
  return { kind, before, after };
}

export function undoMotionBulk(
  current: MotionSceneDraft[], undo: MotionBulkUndo | null,
): MotionSceneDraft[] | null {
  return undo && current === undo.after ? undo.before : null;
}

export function redoMotionBulk(
  current: MotionSceneDraft[], undo: MotionBulkUndo | null,
): MotionSceneDraft[] | null {
  return undo && current === undo.before ? undo.after : null;
}

/**
 * Multi-step undo/redo history over bulk rewrites (capped). `past` and
 * `future` are stacks whose last entry is the next undo/redo. The same
 * identity check applies per step: undo only while the scenes are
 * exactly the top entry's result, redo only while they are exactly its
 * original — a manual edit in between disables both, so history never
 * clobbers later work. Applying a new rewrite clears the redo stack,
 * and a rewrite whose starting point is not the previous entry's
 * result (manual edits happened in between) drops the now-unreachable
 * older entries instead of offering undo steps that cannot apply.
 */
export const MOTION_BULK_HISTORY_LIMIT = 20;
export interface MotionBulkHistory {
  past: MotionBulkUndo[];
  future: MotionBulkUndo[];
}

export const emptyMotionBulkHistory: MotionBulkHistory = { past: [], future: [] };

export function pushMotionBulkHistory(
  history: MotionBulkHistory, kind: MotionBulkKind,
  before: MotionSceneDraft[], after: MotionSceneDraft[],
): MotionBulkHistory {
  const entry = createMotionBulkUndo(kind, before, after);
  if (!entry) return history;
  const top = history.past[history.past.length - 1];
  const past = top && top.after === before ? [...history.past, entry] : [entry];
  return { past: past.slice(-MOTION_BULK_HISTORY_LIMIT), future: [] };
}

export interface MotionBulkHistoryStep {
  scenes: MotionSceneDraft[];
  history: MotionBulkHistory;
  kind: MotionBulkKind;
}

export function undoMotionBulkHistory(
  current: MotionSceneDraft[], history: MotionBulkHistory,
): MotionBulkHistoryStep | null {
  const entry = history.past[history.past.length - 1];
  if (!entry || current !== entry.after) return null;
  return {
    scenes: entry.before,
    history: { past: history.past.slice(0, -1), future: [...history.future, entry] },
    kind: entry.kind,
  };
}

export function redoMotionBulkHistory(
  current: MotionSceneDraft[], history: MotionBulkHistory,
): MotionBulkHistoryStep | null {
  const entry = history.future[history.future.length - 1];
  if (!entry || current !== entry.before) return null;
  return {
    scenes: entry.after,
    history: { past: [...history.past, entry], future: history.future.slice(0, -1) },
    kind: entry.kind,
  };
}
