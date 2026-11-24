// Script → Video ("faceless" short) shared types. Design follows the
// MoneyPrinterTurbo pipeline (topic → LLM script + keywords → stock footage →
// TTS → subtitles from TTS word boundaries → BGM → aspect ratio); the code is
// this repo's own TypeScript, built on the editor's existing building blocks.
import type { TranscriptWord } from '../transcript/types';
import type { CaptionTemplate } from '../captions/types';

export type AspectPreset = '9:16' | '16:9' | '1:1';
/** What the user asked for; `auto` picks the best available source per scene. */
export type VisualSource = 'auto' | 'stock' | 'ai-image' | 'offline';
/** A concrete source the orchestrator can try (offline never fails). */
export type VisualAttempt = 'stock' | 'ai-image' | 'offline';
/** `generate` asks the LLM to write the script; `verbatim` narrates the given text as-is. */
export type ScriptMode = 'generate' | 'verbatim';

/** One scene of the planned script. */
export interface ScriptScene {
  /** Spoken narration (Egyptian Arabic by default). */
  narration: string;
  /** English stock-search keywords (Pexels/Pixabay work best in English). */
  keywords: string[];
  /** English one-line visual description, used as the AI-image prompt. */
  visual?: string;
  /** Optional short on-screen title. */
  title?: string;
}

export interface ScriptPlan {
  title: string;
  scenes: ScriptScene[];
}

export interface ScriptToVideoOptions {
  topic: string;
  /** Target length in seconds (~30/60/90). */
  durationSeconds: number;
  aspect: AspectPreset;
  /** Edge voice id, e.g. ar-EG-SalmaNeural. */
  voice: string;
  visualSource: VisualSource;
  scriptMode?: ScriptMode;
  /** Explicit scene count; derived from the duration when absent. */
  sceneCount?: number;
  captionTemplate?: CaptionTemplate;
  /** Add the bundled background-music bed at a low volume (default true). */
  backgroundMusic?: boolean;
  /** Speak without TTS (no Edge acknowledgement): captions use estimated timing. */
  voiceover?: boolean;
  /** TTS speed 0.5–2 (default 1). */
  speed?: number;
  /** Pre-written scenes (agent path): skips the LLM call. */
  scenes?: ScriptScene[];
  /** Name of the new sequence; defaults to the plan title. */
  name?: string;
}

/** Synthesized narration for one scene. */
export interface SceneAudio {
  durationMs: number;
  /** Word timings relative to the start of this scene's audio (ms). */
  words: TranscriptWord[];
}

/** What the layout needs to know about a scene's chosen visual. */
export type SceneVisualPlan =
  | { kind: 'video'; sourceFrames: number }
  | { kind: 'image' }
  | { kind: 'solid'; color: string };

export interface LayoutSceneInput {
  narration: string;
  title?: string;
  audio?: SceneAudio;
  visual: SceneVisualPlan;
  /** Force an on-screen title for this scene (offline cards always show one). */
  showTitle?: boolean;
}

export interface LayoutSegment {
  startFrame: number;
  durationInFrames: number;
  /** Source in-point (frames, source clock). */
  srcInFrame: number;
  /** Playback rate (1 = normal; < 1 stretches a short stock clip). */
  playbackRate: number;
}

export interface LayoutScene {
  index: number;
  startFrame: number;
  durationInFrames: number;
  visual: SceneVisualPlan;
  visualSegments: LayoutSegment[];
  voice?: { startFrame: number; durationInFrames: number };
  title?: { startFrame: number; durationInFrames: number; text: string };
}

export interface TimelineLayout {
  fps: number;
  width: number;
  height: number;
  totalFrames: number;
  scenes: LayoutScene[];
  /** Absolute timeline-ms caption words for the whole video. */
  captionWords: TranscriptWord[];
  /** Whether caption timing came from TTS word boundaries (vs. estimates). */
  captionTiming: 'tts' | 'estimated' | 'mixed';
  bgmSegments: LayoutSegment[];
}

/** Progress stages reported by the orchestrator (UI maps them to i18n keys). */
export type ScriptToVideoStage = 'preflight' | 'script' | 'voice' | 'visuals' | 'captions' | 'assemble' | 'done';

export interface ScriptToVideoProgress {
  stage: ScriptToVideoStage;
  /** 0..1 overall. */
  fraction: number;
  /** Scene counter within the stage (1-based) when applicable. */
  current?: number;
  total?: number;
}

/** Stable warning codes (UI localizes; the agent tool returns them verbatim). */
export type ScriptToVideoWarning =
  | 'llm_unavailable_used_verbatim'
  | 'llm_reply_unparsed_used_text'
  | 'voice_disabled_estimated_timing'
  | 'voice_failed_estimated_timing'
  | 'stock_unavailable'
  | 'image_unavailable'
  | 'stock_scene_fallback'
  | 'image_scene_fallback'
  | 'bgm_unavailable';
