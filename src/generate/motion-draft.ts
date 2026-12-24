import type { MotionKind, MotionRatio } from './motion';
import {
  MOTION_SCENE_LIMIT, MOTION_SCENE_MAX_SECONDS, MOTION_SCENE_MIN_SECONDS,
  type MotionSceneDraft,
} from './motion-scenes';

/**
 * Autosaved draft of the local motion-video studio (scenes, captions,
 * script, voice/music picks and render settings) so closing the panel
 * or the app does not lose a half-built shorts sequence. Stored only in
 * this browser's localStorage — nothing leaves the device.
 *
 * Only durable pool paths (/media/...) are persisted: blob:/data: srcs
 * are transient upload placeholders that are dead after a reload, so a
 * scene still pointing at one is dropped rather than restored broken.
 */
export interface MotionDraft {
  scenes: MotionSceneDraft[];
  audioSrc: string;
  musicSrc: string;
  musicVolume: number;
  motion: MotionKind;
  ratio: MotionRatio;
  seconds: number;
  script: string;
}

export const MOTION_DRAFT_KEY = 'cc.studio.motionDraft.v1';

const MOTIONS: MotionKind[] = ['zoom-in', 'zoom-out', 'pan-left', 'pan-right'];
const RATIOS: MotionRatio[] = ['9:16', '16:9', '1:1'];
const CAPTION_MAX = 280;
const SCRIPT_MAX = 8000;

export function emptyMotionDraft(): MotionDraft {
  return {
    scenes: [], audioSrc: '', musicSrc: '', musicVolume: 15,
    motion: 'zoom-in', ratio: '9:16', seconds: 5, script: '',
  };
}

const isDurableSrc = (src: unknown): src is string =>
  typeof src === 'string' && src.startsWith('/media/') && !src.includes('..');

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function sanitizeScene(raw: unknown): MotionSceneDraft | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (!isDurableSrc(s.src)) return null;
  const seconds = typeof s.seconds === 'number' && Number.isFinite(s.seconds)
    ? clamp(s.seconds, MOTION_SCENE_MIN_SECONDS, MOTION_SCENE_MAX_SECONDS)
    : '';
  return {
    id: typeof s.id === 'string' && s.id ? s.id : `scene_${Math.random().toString(36).slice(2)}`,
    src: s.src,
    name: typeof s.name === 'string' ? s.name.slice(0, 200) : '',
    caption: typeof s.caption === 'string' ? s.caption.slice(0, CAPTION_MAX) : '',
    motion: MOTIONS.includes(s.motion as MotionKind) ? (s.motion as MotionKind) : '',
    seconds,
  };
}

/** Validate anything read back from storage; corrupt data yields null. */
export function parseMotionDraft(raw: string | null): MotionDraft | null {
  if (!raw) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return null; }
  if (!parsed || typeof parsed !== 'object') return null;
  const d = parsed as Record<string, unknown>;
  if (d.version !== 1) return null;
  const base = emptyMotionDraft();
  const seenIds = new Set<string>();
  const scenes = (Array.isArray(d.scenes) ? d.scenes : [])
    .map(sanitizeScene)
    .filter((s): s is MotionSceneDraft => s !== null)
    .filter((s) => (seenIds.has(s.id) ? false : (seenIds.add(s.id), true)))
    .slice(0, MOTION_SCENE_LIMIT);
  return {
    scenes,
    audioSrc: isDurableSrc(d.audioSrc) ? d.audioSrc : '',
    musicSrc: isDurableSrc(d.musicSrc) ? d.musicSrc : '',
    musicVolume: typeof d.musicVolume === 'number' && Number.isFinite(d.musicVolume)
      ? clamp(Math.round(d.musicVolume), 0, 100) : base.musicVolume,
    motion: MOTIONS.includes(d.motion as MotionKind) ? (d.motion as MotionKind) : base.motion,
    ratio: RATIOS.includes(d.ratio as MotionRatio) ? (d.ratio as MotionRatio) : base.ratio,
    seconds: typeof d.seconds === 'number' && Number.isFinite(d.seconds)
      ? clamp(d.seconds, MOTION_SCENE_MIN_SECONDS, MOTION_SCENE_MAX_SECONDS) : base.seconds,
    script: typeof d.script === 'string' ? d.script.slice(0, SCRIPT_MAX) : '',
  };
}

export function serializeMotionDraft(draft: MotionDraft): string {
  return JSON.stringify({
    version: 1,
    scenes: draft.scenes.filter((s) => isDurableSrc(s.src)).slice(0, MOTION_SCENE_LIMIT),
    audioSrc: isDurableSrc(draft.audioSrc) ? draft.audioSrc : '',
    musicSrc: isDurableSrc(draft.musicSrc) ? draft.musicSrc : '',
    musicVolume: draft.musicVolume,
    motion: draft.motion,
    ratio: draft.ratio,
    seconds: draft.seconds,
    script: draft.script.slice(0, SCRIPT_MAX),
  });
}

type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const defaultStorage = (): DraftStorage | undefined => {
  try { return globalThis.localStorage; } catch { return undefined; }
};

export function loadMotionDraft(storage: DraftStorage | undefined = defaultStorage()): MotionDraft {
  try {
    return parseMotionDraft(storage?.getItem(MOTION_DRAFT_KEY) ?? null) ?? emptyMotionDraft();
  } catch { return emptyMotionDraft(); }
}

export function saveMotionDraft(
  draft: MotionDraft, storage: DraftStorage | undefined = defaultStorage(),
): void {
  try { storage?.setItem(MOTION_DRAFT_KEY, serializeMotionDraft(draft)); } catch { /* quota/blocked: draft is best-effort */ }
}

export function clearMotionDraft(storage: DraftStorage | undefined = defaultStorage()): void {
  try { storage?.removeItem(MOTION_DRAFT_KEY); } catch { /* best effort */ }
}
