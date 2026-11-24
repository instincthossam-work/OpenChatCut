export { SCRIPT_TO_VIDEO_TOOL_NAMES, SCRIPT_TO_VIDEO_TOOL_SCHEMAS } from './schemas/script-to-video-tools';
import type { AgentContext } from '../context';
import type { CaptionTemplate } from '../../captions/types';
import { ARABIC_CAPTION_TEMPLATES } from '../../captions/styles';
import { EDGE_DEFAULT_VOICE } from '../../../shared/edge-tts-voices';
import {
  createBrowserDeps, EDGE_SETTINGS_ROUTE, loadScriptToVideoPreflight,
  type ScriptToVideoHost, type ScriptToVideoPreflight,
} from '../../script-to-video/browserDeps';
import { isAspectPreset } from '../../script-to-video/layout';
import { runScriptToVideo, ScriptToVideoError, type ScriptToVideoDeps } from '../../script-to-video/orchestrator';
import { clampDurationSeconds } from '../../script-to-video/prompt';
import type { ScriptScene, ScriptToVideoOptions, ScriptToVideoProgress } from '../../script-to-video/types';

type Args = Record<string, unknown>;

const VISUAL_SOURCES = new Set(['auto', 'stock', 'ai-image', 'offline']);
const EDGE_VOICE_ID = /^[a-z]{2,3}-[A-Z]{2,4}(?:-[A-Za-z]+)?-[A-Za-z]+Neural$/u;
const str = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function toolScenes(raw: unknown): ScriptScene[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const scenes = raw.flatMap((row): ScriptScene[] => {
    if (!row || typeof row !== 'object') return [];
    const scene = row as Record<string, unknown>;
    const narration = str(scene.narration);
    if (!narration) return [];
    const keywords = Array.isArray(scene.keywords) ? scene.keywords.filter((k): k is string => typeof k === 'string') : [];
    return [{ narration, keywords, ...(str(scene.visual) ? { visual: str(scene.visual) } : {}), ...(str(scene.title) ? { title: str(scene.title) } : {}) }];
  });
  return scenes.length ? scenes : undefined;
}

/** Validated tool args → orchestrator options (defaults: 60 s, 9:16, Salma, auto visuals). */
export function scriptToVideoOptionsFromArgs(args: Args): ScriptToVideoOptions {
  const voice = str(args.voice);
  const caption = str(args.captionStyle);
  const scenes = toolScenes(args.scenes);
  return {
    topic: str(args.topic),
    durationSeconds: clampDurationSeconds(args.durationSeconds),
    aspect: isAspectPreset(args.aspect) ? args.aspect : '9:16',
    voice: EDGE_VOICE_ID.test(voice) ? voice : EDGE_DEFAULT_VOICE,
    visualSource: VISUAL_SOURCES.has(str(args.visualSource)) ? str(args.visualSource) as ScriptToVideoOptions['visualSource'] : 'auto',
    scriptMode: args.scriptMode === 'verbatim' ? 'verbatim' : 'generate',
    ...(typeof args.sceneCount === 'number' ? { sceneCount: args.sceneCount } : {}),
    captionTemplate: (ARABIC_CAPTION_TEMPLATES as readonly string[]).includes(caption) ? caption as CaptionTemplate : 'ar-karaoke',
    backgroundMusic: args.backgroundMusic !== false,
    voiceover: args.voiceover !== false,
    ...(typeof args.speed === 'number' ? { speed: args.speed } : {}),
    ...(str(args.name) ? { name: str(args.name) } : {}),
    ...(scenes ? { scenes } : {}),
  };
}

function progressNote(progress: ScriptToVideoProgress): string {
  const counter = progress.current && progress.total ? ` ${progress.current}/${progress.total}` : '';
  return `Script → Video: ${progress.stage}${counter} (${Math.round(progress.fraction * 100)}%)`;
}

export interface ScriptToVideoToolSeams {
  preflight?: () => Promise<ScriptToVideoPreflight>;
  createDeps?: (host: ScriptToVideoHost, preflight: ScriptToVideoPreflight) => ScriptToVideoDeps;
}

export async function execCreateVideoFromTopic(args: Args, ctx: AgentContext, seams: ScriptToVideoToolSeams = {}): Promise<unknown> {
  const options = scriptToVideoOptionsFromArgs(args);
  if (!options.topic && !options.scenes) return { error: 'topic is required', code: 'empty_topic' };
  const preflight = await (seams.preflight ?? loadScriptToVideoPreflight)();
  const deps = (seams.createDeps ?? createBrowserDeps)(ctx, preflight);
  try {
    const result = await runScriptToVideo(options, deps, { onProgress: (p) => ctx.onToolProgress?.(progressNote(p)) });
    return {
      ok: true,
      timelineId: result.timelineId,
      name: result.name,
      addedTo: 'new-sequence',
      scenes: result.plan.scenes.length,
      durationSeconds: result.durationSeconds,
      visuals: result.visuals,
      voicedScenes: result.voiced,
      captionTiming: result.captionTiming,
      captionWords: result.captionWordCount,
      items: result.itemCount,
      warnings: result.warnings,
      script: result.plan.scenes.map((scene) => ({ narration: scene.narration, keywords: scene.keywords, ...(scene.title ? { title: scene.title } : {}) })),
      note: 'Assembled as one undo step on a new active sequence; captions are word-synced from the TTS boundaries.',
    };
  } catch (error) {
    if (error instanceof ScriptToVideoError) {
      return {
        error: error.message,
        code: error.code,
        ...(error.code === 'voice_not_acknowledged'
          ? { settingsRoute: EDGE_SETTINGS_ROUTE, hint: 'Ask the user to open Settings → Voice → Edge TTS and tick the risk acknowledgement, or call again with voiceover=false.' }
          : {}),
      };
    }
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export async function execScriptToVideoTool(name: string, args: Args, ctx: AgentContext): Promise<unknown> {
  if (name === 'create_video_from_topic') return execCreateVideoFromTopic(args, ctx);
  return { error: `unknown tool ${name}` };
}
