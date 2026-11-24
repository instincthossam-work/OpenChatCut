// Timeline layout math for Script → Video (pure): scene timing from the TTS
// durations, visual segments per scene, the voice clip, absolute caption words
// (each scene's TTS word boundaries shifted by the scene start) and a looped BGM bed.
import type { TranscriptWord } from '../transcript/types';
import { estimateSpeechMs } from './prompt';
import type {
  AspectPreset, LayoutScene, LayoutSceneInput, LayoutSegment, SceneVisualPlan, TimelineLayout,
} from './types';

export const ASPECT_PRESETS: Record<AspectPreset, { width: number; height: number; orientation: 'vertical' | 'horizontal' | 'square' }> = {
  '9:16': { width: 1080, height: 1920, orientation: 'vertical' },
  '16:9': { width: 1920, height: 1080, orientation: 'horizontal' },
  '1:1': { width: 1080, height: 1080, orientation: 'square' },
};

export function isAspectPreset(value: unknown): value is AspectPreset {
  return value === '9:16' || value === '16:9' || value === '1:1';
}

/** Breath after each scene's narration before the next scene starts. */
export const SCENE_TAIL_MS = 350;
/** A stock clip may be slowed down to this rate before it is looped instead. */
export const MIN_STRETCH_RATE = 0.6;
/** Default on-screen title length. */
export const TITLE_SECONDS = 3;
export const BGM_VOLUME = 0.12;

const msToFrames = (ms: number, fps: number) => Math.round((ms / 1000) * fps);
const framesToMs = (frames: number, fps: number) => (frames / fps) * 1000;

/** Spread `durationMs` over the words of `text`, weighted by word length (no TTS timings). */
export function estimateWordTimings(text: string, durationMs: number): TranscriptWord[] {
  const words = text.trim().split(/\s+/u).filter(Boolean);
  if (!words.length || durationMs <= 0) return [];
  const weights = words.map((word) => Math.max(2, word.replace(/[^\p{L}\p{N}]/gu, '').length) + 1);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const out: TranscriptWord[] = [];
  let cursor = 0;
  words.forEach((word, index) => {
    const span = (weights[index]! / total) * durationMs;
    out.push({ text: word.replace(/[.,!?؟،؛:]+$/u, '') || word, start: Math.round(cursor), end: Math.round(cursor + span) });
    cursor += span;
  });
  return out;
}

/** Visual segments that cover `durationInFrames` with a source of `visual`. */
export function visualSegments(visual: SceneVisualPlan, startFrame: number, durationInFrames: number): LayoutSegment[] {
  if (visual.kind !== 'video') return [{ startFrame, durationInFrames, srcInFrame: 0, playbackRate: 1 }];
  const source = Math.max(1, Math.floor(visual.sourceFrames));
  if (source >= durationInFrames) return [{ startFrame, durationInFrames, srcInFrame: 0, playbackRate: 1 }];
  const ratio = source / durationInFrames;
  if (ratio >= MIN_STRETCH_RATE) {
    // Slightly slow the clip so it spans the scene: source span = duration × rate ≤ source.
    const rate = Math.floor(ratio * 1000) / 1000;
    return [{ startFrame, durationInFrames, srcInFrame: 0, playbackRate: rate }];
  }
  const segments: LayoutSegment[] = [];
  for (let offset = 0; offset < durationInFrames; offset += source) {
    segments.push({ startFrame: startFrame + offset, durationInFrames: Math.min(source, durationInFrames - offset), srcInFrame: 0, playbackRate: 1 });
  }
  return segments;
}

/** Back-to-back copies of a `sourceFrames` long bed until `totalFrames` is covered. */
export function loopSegments(sourceFrames: number, totalFrames: number): LayoutSegment[] {
  const source = Math.max(1, Math.floor(sourceFrames));
  const segments: LayoutSegment[] = [];
  for (let start = 0; start < totalFrames; start += source) {
    segments.push({ startFrame: start, durationInFrames: Math.min(source, totalFrames - start), srcInFrame: 0, playbackRate: 1 });
  }
  return segments;
}

/** Absolute caption words: scene-relative TTS words shifted by the scene's start. */
export function offsetSceneWords(words: readonly TranscriptWord[], sceneStartFrame: number, fps: number, sceneIndex: number): TranscriptWord[] {
  const offsetMs = Math.round(framesToMs(sceneStartFrame, fps));
  return words
    .filter((word) => word.text.trim() && Number.isFinite(word.start) && Number.isFinite(word.end))
    .map((word, wordIndex) => ({
      id: `s2v-${sceneIndex}-${wordIndex}`,
      text: word.text.trim(),
      start: Math.max(0, Math.round(word.start)) + offsetMs,
      end: Math.max(Math.round(word.start) + 1, Math.round(word.end)) + offsetMs,
    }));
}

export interface LayoutInput {
  fps: number;
  aspect: AspectPreset;
  scenes: readonly LayoutSceneInput[];
  speed?: number;
  /** BGM bed length in frames at `fps`; omitted = no music. */
  bgmSourceFrames?: number;
  /** Show the scene titles that the script provides (offline cards always do). */
  showTitles?: boolean;
}

export function planTimelineLayout(input: LayoutInput): TimelineLayout {
  const fps = input.fps > 0 ? input.fps : 30;
  const canvas = ASPECT_PRESETS[input.aspect];
  const scenes: LayoutScene[] = [];
  const captionWords: TranscriptWord[] = [];
  let tts = 0;
  let estimated = 0;
  let cursor = 0;
  input.scenes.forEach((scene, index) => {
    const speechMs = scene.audio ? scene.audio.durationMs : estimateSpeechMs(scene.narration, input.speed);
    const durationInFrames = Math.max(fps, msToFrames(speechMs + SCENE_TAIL_MS, fps));
    const startFrame = cursor;
    const voiceFrames = scene.audio ? Math.max(1, Math.min(durationInFrames, msToFrames(scene.audio.durationMs, fps))) : 0;
    const words = scene.audio?.words.length ? scene.audio.words : estimateWordTimings(scene.narration, speechMs);
    if (scene.audio?.words.length) tts++; else estimated++;
    captionWords.push(...offsetSceneWords(words, startFrame, fps, index));
    const titleText = scene.title?.trim();
    const wantsTitle = Boolean(titleText) && (scene.showTitle || input.showTitles);
    scenes.push({
      index,
      startFrame,
      durationInFrames,
      visual: scene.visual,
      visualSegments: visualSegments(scene.visual, startFrame, durationInFrames),
      ...(voiceFrames ? { voice: { startFrame, durationInFrames: voiceFrames } } : {}),
      ...(wantsTitle && titleText
        ? { title: { startFrame, durationInFrames: Math.min(durationInFrames, Math.round(TITLE_SECONDS * fps)), text: titleText } }
        : {}),
    });
    cursor += durationInFrames;
  });
  const totalFrames = Math.max(cursor, 1);
  return {
    fps,
    width: canvas.width,
    height: canvas.height,
    totalFrames,
    scenes,
    captionWords,
    captionTiming: estimated === 0 ? 'tts' : tts === 0 ? 'estimated' : 'mixed',
    bgmSegments: input.bgmSourceFrames && input.bgmSourceFrames > 0 ? loopSegments(input.bgmSourceFrames, totalFrames) : [],
  };
}
