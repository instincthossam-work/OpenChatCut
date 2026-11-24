// Prompt building + duration estimates for the Script → Video planner (pure).
import type { ScriptScene } from './types';

/** Egyptian-Arabic Edge voices speak roughly this many words per second at speed 1. */
export const ARABIC_WORDS_PER_SECOND = 2.3;
const MS_PER_WORD = 1000 / ARABIC_WORDS_PER_SECOND;
const PAUSE_MS = 220;
const MIN_SCENE_MS = 1200;

export const MIN_DURATION_SECONDS = 10;
export const MAX_DURATION_SECONDS = 180;
export const MIN_SCENES = 2;
export const MAX_SCENES = 12;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function clampDurationSeconds(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 60;
  return Math.round(clamp(n, MIN_DURATION_SECONDS, MAX_DURATION_SECONDS));
}

/** Scene count for a target length: 30 s → 4, 60 s → 6, 90 s → 9. */
export function sceneCountFor(durationSeconds: number, requested?: number): number {
  if (typeof requested === 'number' && Number.isFinite(requested)) {
    return Math.round(clamp(requested, MIN_SCENES, MAX_SCENES));
  }
  return Math.round(clamp(Math.round(clampDurationSeconds(durationSeconds) / 11) + 1, MIN_SCENES, MAX_SCENES));
}

/** Total narration words that fit the target length. */
export function targetWordCount(durationSeconds: number): number {
  return Math.max(8, Math.round(clampDurationSeconds(durationSeconds) * ARABIC_WORDS_PER_SECOND));
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/u).filter(Boolean).length;
}

/** Spoken length estimate (ms) for text without TTS timings. */
export function estimateSpeechMs(text: string, speed = 1): number {
  const words = countWords(text);
  if (!words) return 0;
  const pauses = (text.match(/[.!?؟،,؛:\n]/gu) ?? []).length;
  const rate = speed > 0 ? speed : 1;
  return Math.max(MIN_SCENE_MS, Math.round((words * MS_PER_WORD + pauses * PAUSE_MS) / rate));
}

export function estimatePlanSeconds(scenes: readonly Pick<ScriptScene, 'narration'>[], speed = 1): number {
  return Math.round(scenes.reduce((sum, scene) => sum + estimateSpeechMs(scene.narration, speed), 0) / 100) / 10;
}

export interface ScriptPrompt {
  system: string;
  prompt: string;
  maxOutputTokens: number;
}

/** LLM request for an Egyptian-Arabic script split into `sceneCount` scenes, strict JSON out. */
export function buildScriptPrompt(input: { topic: string; durationSeconds: number; sceneCount: number }): ScriptPrompt {
  const duration = clampDurationSeconds(input.durationSeconds);
  const scenes = Math.round(clamp(input.sceneCount, MIN_SCENES, MAX_SCENES));
  const words = targetWordCount(duration);
  const perScene = Math.max(4, Math.round(words / scenes));
  const system = [
    'You write voiceover scripts for short vertical social videos (Reels/TikTok/Shorts).',
    'Write the narration in natural spoken Egyptian Arabic (العامية المصرية), not Modern Standard Arabic.',
    'Open with a strong hook in the first scene and end with a short call to action.',
    'Narration must be plain spoken text: no emojis, hashtags, stage directions, brackets, or speaker labels.',
    'Reply with ONE JSON object only — no markdown fences, no commentary before or after it.',
  ].join('\n');
  const prompt = [
    `Topic: ${input.topic.trim()}`,
    `Target length: about ${duration} seconds of speech ≈ ${words} Arabic words in total.`,
    `Split it into exactly ${scenes} scenes of about ${perScene} words each.`,
    '',
    'JSON shape:',
    '{"title":"<short Arabic video title>","scenes":[{"narration":"<Egyptian Arabic narration>","keywords":["<english stock search term>","<another>"],"visual":"<one English sentence describing the shot>","title":"<optional 2-5 word Arabic on-screen title>"}]}',
    '',
    'Rules:',
    '- "keywords": 2 to 4 short ENGLISH phrases that a stock-footage site (Pexels/Pixabay) can match, concrete and visual (e.g. "cairo street night", "coffee cup closeup").',
    '- "visual": English, describes a photographable scene with no text or logos in it.',
    '- "title" is optional; omit it when the scene does not need one.',
    '- Use double quotes, no trailing commas, escape quotes inside strings.',
  ].join('\n');
  // Arabic JSON is token-dense; leave generous headroom over the narration itself.
  return { system, prompt, maxOutputTokens: Math.min(8000, 1200 + words * 12) };
}
