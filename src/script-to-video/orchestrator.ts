// Script → Video orchestrator: script → per-scene TTS → visuals → captions →
// one-batch assembly, with progress and cancellation. Every side effect goes
// through `ScriptToVideoDeps`, so verifies run it with fakes and the browser /
// agent tool supply the real adapters (browserDeps.ts).
import type { CaptionTemplate } from '../captions/types';
import type { AtomicAction } from '../editor/reduce';
import type { MediaAsset } from '../editor/types';
import type { TranscriptWord } from '../transcript/types';
import type { Tpl } from '../types';
import { buildAssemblyActions, type ResolvedScene, type ResolvedVisual } from './assemble';
import { ASPECT_PRESETS, planTimelineLayout } from './layout';
import { parseScriptReply, planFromJson, verbatimPlan } from './parse';
import { buildScriptPrompt, clampDurationSeconds, estimateSpeechMs, sceneCountFor } from './prompt';
import {
  imagePromptFor, offlineColor, offlineTitle, planVisualAttempts, rankStockResults,
  type ScriptToVideoCaps, type StockCandidate,
} from './strategy';
import type {
  LayoutSceneInput, SceneAudio, ScriptPlan, ScriptScene, ScriptToVideoOptions,
  ScriptToVideoProgress, ScriptToVideoWarning, TimelineLayout,
} from './types';

export type ScriptToVideoErrorCode = 'cancelled' | 'empty_topic' | 'voice_not_acknowledged' | 'no_scenes';

export class ScriptToVideoError extends Error {
  readonly code: ScriptToVideoErrorCode;
  constructor(code: ScriptToVideoErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'ScriptToVideoError';
    this.code = code;
  }
}

/** Raised by a voice adapter when the server reports the missing Edge acknowledgement. */
export class VoiceNotAcknowledgedError extends Error {
  constructor(message = 'Edge TTS risk not acknowledged') { super(message); this.name = 'VoiceNotAcknowledgedError'; }
}

export interface ScriptToVideoDeps {
  fps: number;
  caps: ScriptToVideoCaps;
  generateText(request: { system: string; prompt: string; maxOutputTokens: number }, signal: AbortSignal): Promise<string>;
  synthesizeVoice(request: { text: string; voice: string; speed: number; name: string }, signal: AbortSignal): Promise<{ asset: MediaAsset; words: TranscriptWord[] }>;
  searchStock(request: { query: string; orientation: 'vertical' | 'horizontal' | 'square' }, signal: AbortSignal): Promise<StockCandidate[]>;
  importStock(candidate: StockCandidate, name: string, signal: AbortSignal): Promise<MediaAsset | null>;
  generateImage(request: { prompt: string; aspect: ScriptToVideoOptions['aspect']; name: string }, signal: AbortSignal): Promise<MediaAsset | null>;
  /** Bundled background-music bed, or null when none is available. */
  backgroundMusic?(): MediaAsset | null;
  titleTemplate?: Tpl;
  /** Tab order for the new sequence. */
  sequenceOrder: number;
  /** Commit the assembly as one undo step (EditorCommands.batch). */
  commit(actions: AtomicAction[], label: string): void;
  newId?: (prefix: string) => string;
}

export interface ScriptToVideoRun {
  signal?: AbortSignal;
  onProgress?: (progress: ScriptToVideoProgress) => void;
}

export interface ScriptToVideoResult {
  timelineId: string;
  name: string;
  plan: ScriptPlan;
  durationSeconds: number;
  visuals: { stock: number; image: number; offline: number };
  voiced: number;
  captionTiming: TimelineLayout['captionTiming'];
  captionWordCount: number;
  itemCount: number;
  warnings: ScriptToVideoWarning[];
}

const WEIGHTS = { script: 0.15, voice: 0.35, visuals: 0.4 } as const;
const DEFAULT_CAPTION: CaptionTemplate = 'ar-karaoke';

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new ScriptToVideoError('cancelled', 'Script to video was cancelled.');
}

/** Map a dependency failure; an abort always wins over the dependency's own error. */
function rethrowIfCancelled(signal: AbortSignal, error: unknown): void {
  if (signal.aborted) throw new ScriptToVideoError('cancelled', 'Script to video was cancelled.');
  if (error instanceof ScriptToVideoError) throw error;
}

async function planScript(options: ScriptToVideoOptions, deps: ScriptToVideoDeps, signal: AbortSignal, warn: (w: ScriptToVideoWarning) => void): Promise<ScriptPlan> {
  const duration = clampDurationSeconds(options.durationSeconds);
  const sceneCount = sceneCountFor(duration, options.sceneCount);
  const topic = options.topic.trim();
  if (options.scenes?.length) {
    const plan = planFromJson({ title: options.name ?? topic, scenes: options.scenes }, topic.slice(0, 60));
    if (plan) return plan;
  }
  if (options.scriptMode === 'verbatim') return verbatimPlan(topic, sceneCount);
  const request = buildScriptPrompt({ topic, durationSeconds: duration, sceneCount });
  let reply = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const prompt = attempt === 0 ? request.prompt
        : `${request.prompt}\n\nYour previous reply was not valid JSON. Reply again with the JSON object only.`;
      reply = await deps.generateText({ ...request, prompt }, signal);
    } catch (error) {
      rethrowIfCancelled(signal, error);
      warn('llm_unavailable_used_verbatim');
      return verbatimPlan(topic, sceneCount);
    }
    throwIfAborted(signal);
    const parsed = parseScriptReply(reply, topic.slice(0, 60));
    if (parsed.ok) return parsed.plan;
  }
  // Prose instead of JSON: narrate the reply itself rather than failing the run.
  warn('llm_reply_unparsed_used_text');
  const fromReply = verbatimPlan(reply.replace(/[{}[\]"]/gu, ' '), sceneCount);
  return fromReply.scenes.length ? fromReply : verbatimPlan(topic, sceneCount);
}

async function stockVisual(scene: ScriptScene, index: number, sceneSeconds: number, options: ScriptToVideoOptions, deps: ScriptToVideoDeps, signal: AbortSignal, used: Set<string>): Promise<ResolvedVisual | null> {
  const orientation = ASPECT_PRESETS[options.aspect].orientation;
  const queries = [scene.keywords.join(' '), ...scene.keywords].filter((q, i, all) => q && all.indexOf(q) === i).slice(0, 3);
  for (const query of queries) {
    let results: StockCandidate[];
    try {
      results = await deps.searchStock({ query, orientation }, signal);
    } catch (error) {
      rethrowIfCancelled(signal, error);
      continue;
    }
    for (const candidate of rankStockResults(results, options.aspect, sceneSeconds, used).slice(0, 2)) {
      try {
        const asset = await deps.importStock(candidate, `Scene ${index + 1} · ${query}`, signal);
        if (asset && (asset.kind === 'video' || asset.kind === 'image')) {
          used.add(candidate.importUrl);
          return { kind: asset.kind, asset };
        }
      } catch (error) {
        rethrowIfCancelled(signal, error);
      }
    }
  }
  return null;
}

export async function runScriptToVideo(options: ScriptToVideoOptions, deps: ScriptToVideoDeps, run: ScriptToVideoRun = {}): Promise<ScriptToVideoResult> {
  const signal = run.signal ?? new AbortController().signal;
  const warnings: ScriptToVideoWarning[] = [];
  const warn = (w: ScriptToVideoWarning) => { if (!warnings.includes(w)) warnings.push(w); };
  const report = (progress: ScriptToVideoProgress) => run.onProgress?.(progress);
  const topic = options.topic.trim();
  if (!topic && !options.scenes?.length) throw new ScriptToVideoError('empty_topic', 'A topic is required.');
  const wantVoice = options.voiceover !== false;
  if (wantVoice && !deps.caps.edgeVoice) {
    throw new ScriptToVideoError('voice_not_acknowledged', 'Edge TTS needs its risk acknowledgement in Settings → Voice → Edge TTS.');
  }
  if (!wantVoice) warn('voice_disabled_estimated_timing');
  const speed = typeof options.speed === 'number' && options.speed >= 0.5 && options.speed <= 2 ? options.speed : 1;

  report({ stage: 'preflight', fraction: 0 });
  throwIfAborted(signal);
  report({ stage: 'script', fraction: 0.02 });
  const plan = await planScript(options, deps, signal, warn);
  if (!plan.scenes.length) throw new ScriptToVideoError('no_scenes', 'The script has no scenes.');
  throwIfAborted(signal);
  const total = plan.scenes.length;

  // ── per-scene TTS ────────────────────────────────────────────────────────
  const audio: Array<{ asset: MediaAsset; audio: SceneAudio } | undefined> = [];
  let voiceBroken = !wantVoice;
  for (let i = 0; i < total; i++) {
    report({ stage: 'voice', fraction: WEIGHTS.script + (WEIGHTS.voice * i) / total, current: i + 1, total });
    if (voiceBroken) { audio.push(undefined); continue; }
    try {
      const voiced = await deps.synthesizeVoice({ text: plan.scenes[i]!.narration, voice: options.voice, speed, name: `${plan.title} · ${i + 1}` }, signal);
      const durationMs = Math.max(1, (voiced.asset.durationInFrames / deps.fps) * 1000);
      audio.push({ asset: voiced.asset, audio: { durationMs, words: voiced.words } });
    } catch (error) {
      rethrowIfCancelled(signal, error);
      if (error instanceof VoiceNotAcknowledgedError) {
        throw new ScriptToVideoError('voice_not_acknowledged', error.message);
      }
      // A network/service failure: finish without narration, timing from estimates.
      warn('voice_failed_estimated_timing');
      voiceBroken = true;
      audio.push(undefined);
    }
  }
  throwIfAborted(signal);

  // ── visuals ──────────────────────────────────────────────────────────────
  const { attempts, warnings: visualWarnings } = planVisualAttempts(options.visualSource, deps.caps);
  visualWarnings.forEach(warn);
  const visuals: ResolvedVisual[] = [];
  const counts = { stock: 0, image: 0, offline: 0 };
  const usedStock = new Set<string>();
  let stockBroken = false;
  let imageBroken = false;
  const visualBase = WEIGHTS.script + WEIGHTS.voice;
  for (let i = 0; i < total; i++) {
    report({ stage: 'visuals', fraction: visualBase + (WEIGHTS.visuals * i) / total, current: i + 1, total });
    const scene = plan.scenes[i]!;
    const sceneSeconds = (audio[i]?.audio.durationMs ?? estimateSpeechMs(scene.narration, speed)) / 1000;
    let resolved: ResolvedVisual | null = null;
    for (const attempt of attempts) {
      if (attempt === 'stock' && !stockBroken) {
        resolved = await stockVisual(scene, i, sceneSeconds, options, deps, signal, usedStock);
        if (resolved) { counts.stock++; break; }
        warn('stock_scene_fallback');
      } else if (attempt === 'ai-image' && !imageBroken) {
        try {
          const asset = await deps.generateImage({ prompt: imagePromptFor(scene, topic, options.aspect), aspect: options.aspect, name: `Scene ${i + 1}` }, signal);
          if (asset) { resolved = { kind: 'image', asset }; counts.image++; break; }
        } catch (error) {
          rethrowIfCancelled(signal, error);
          imageBroken = true;
        }
        warn('image_scene_fallback');
      } else if (attempt === 'offline') {
        resolved = { kind: 'solid', color: offlineColor(i) };
        counts.offline++;
        break;
      }
    }
    visuals.push(resolved ?? { kind: 'solid', color: offlineColor(i) });
    throwIfAborted(signal);
  }

  // ── captions + layout ────────────────────────────────────────────────────
  report({ stage: 'captions', fraction: 0.92 });
  const bgm = options.backgroundMusic === false ? null : deps.backgroundMusic?.() ?? null;
  if (options.backgroundMusic !== false && !bgm) warn('bgm_unavailable');
  const layoutScenes: LayoutSceneInput[] = plan.scenes.map((scene, i) => {
    const visual = visuals[i]!;
    const offline = visual.kind === 'solid';
    return {
      narration: scene.narration,
      title: offline ? offlineTitle(scene) : scene.title,
      ...(audio[i] ? { audio: audio[i]!.audio } : {}),
      visual: visual.kind === 'solid' ? { kind: 'solid', color: visual.color }
        : visual.kind === 'video' ? { kind: 'video', sourceFrames: visual.asset.durationInFrames } : { kind: 'image' },
      showTitle: offline,
    };
  });
  const layout = planTimelineLayout({
    fps: deps.fps, aspect: options.aspect, scenes: layoutScenes, speed,
    ...(bgm ? { bgmSourceFrames: bgm.durationInFrames } : {}),
  });

  // ── assembly (single undo step) ──────────────────────────────────────────
  throwIfAborted(signal);
  report({ stage: 'assemble', fraction: 0.96 });
  const name = (options.name?.trim() || plan.title || topic).slice(0, 80);
  const resolvedScenes: ResolvedScene[] = visuals.map((visual, i) => ({ visual, ...(audio[i] ? { voiceAsset: audio[i]!.asset } : {}) }));
  const assembly = buildAssemblyActions({
    layout, scenes: resolvedScenes, ...(bgm ? { bgmAsset: bgm } : {}), name, order: deps.sequenceOrder,
    captionTemplate: options.captionTemplate ?? DEFAULT_CAPTION,
    ...(deps.titleTemplate ? { titleTemplate: deps.titleTemplate } : {}),
    ...(deps.newId ? { newId: deps.newId } : {}),
  });
  deps.commit(assembly.actions, 'Script to video');
  report({ stage: 'done', fraction: 1 });
  return {
    timelineId: assembly.timelineId,
    name,
    plan,
    durationSeconds: Math.round((layout.totalFrames / layout.fps) * 10) / 10,
    visuals: counts,
    voiced: audio.filter(Boolean).length,
    captionTiming: layout.captionTiming,
    captionWordCount: layout.captionWords.length,
    itemCount: assembly.itemCount,
    warnings,
  };
}
