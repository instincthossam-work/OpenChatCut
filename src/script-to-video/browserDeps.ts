// Real Script → Video adapters for the browser editor, built on the existing
// building blocks: generateAgentText (API model or the agy fallback), Edge TTS
// through submitVoice (POST /generate/voice → words.json), the stock-tool
// search/import, image generation (incl. agy jobs), and the bundled BGM.
import type { AgentContext } from '../agent/context';
import { capabilityProviderChoices } from '../agent/capabilities';
import { AUDIO_ASSETS } from '../audio/library';
import { maxOrder } from '../editor/reduce';
import type { EditorCommands } from '../editor/storeCommands';
import type { MediaAsset, ProjectDoc, TimelineState } from '../editor/types';
import { cancelImageJob, fetchAgyImageRoute, requestImage, type SubmitImageArgs } from '../generate/image';
import { trackGenerationProgress } from '../generate/progress';
import { submitVoice } from '../generate/voice';
import type { TranscriptWord } from '../transcript/types';
import type { Tpl } from '../types';
import { VoiceNotAcknowledgedError, type ScriptToVideoDeps } from './orchestrator';
import type { ScriptToVideoCaps, StockCandidate } from './strategy';

/** The slice of the editor the wizard and the agent tool both provide. */
export interface ScriptToVideoHost {
  commands: EditorCommands;
  getState: () => TimelineState;
  getDoc: () => ProjectDoc;
  templates: Tpl[];
}

export interface ScriptToVideoPreflight {
  caps: ScriptToVideoCaps;
  /** Image generator route (`agy` or a configured vendor arg); undefined = server default. */
  imageModel?: string;
}

export const EDGE_SETTINGS_ROUTE = 'voice/edge';
const TITLE_TEMPLATE_ID = 'mg-kinetic-slam';
const BGM_ID = 'aud_drive';
const IMAGE_POLL_MS = 2000;
const IMAGE_MAX_WAIT_MS = 6 * 60_000;

const newId = () => crypto.randomUUID?.() ?? `s2v_${Date.now()}_${Math.random().toString(36).slice(2)}`;
const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
});

/** Reject as soon as `signal` aborts (the wrapped work may still finish in the background). */
function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

/** Fresh capability read (GET /api/keys + agy image route) at wizard/tool start. */
export async function loadScriptToVideoPreflight(): Promise<ScriptToVideoPreflight> {
  const [keys, agy] = await Promise.all([
    fetch('/api/keys').then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<{
      caps?: Record<string, boolean>; models?: Record<string, string>;
    } | null>,
    fetchAgyImageRoute().catch(() => null),
  ]);
  const choices = capabilityProviderChoices('image');
  const imageModel = choices.preferred ?? (agy?.ready ? 'agy' : undefined);
  return {
    caps: {
      stock: keys?.caps?.stock === true,
      image: keys?.caps?.image === true || agy?.ready === true,
      edgeVoice: keys?.models?.EDGE_TTS_RISK_ACK === '1',
    },
    ...(imageModel ? { imageModel } : {}),
  };
}

/** A stock-tool context that collects imported assets instead of dispatching them,
 * so the pool entries land inside the assembly's single undo step. */
function collectingContext(fps: number, sink: MediaAsset[]): AgentContext {
  return {
    commands: { addAsset: (asset: MediaAsset) => { sink.push(asset); } },
    getState: () => ({ fps, width: 1920, height: 1080, items: [], selectedId: null, assets: [] }),
  } as unknown as AgentContext;
}

async function fetchWords(path: string | undefined, signal: AbortSignal): Promise<TranscriptWord[]> {
  if (!path) return [];
  const response = await fetch(path, { signal }).catch(() => null);
  if (!response?.ok) return [];
  const body = await response.json().catch(() => null) as unknown;
  return Array.isArray(body)
    ? body.filter((w): w is TranscriptWord => !!w && typeof w.text === 'string' && Number.isFinite(w.start) && Number.isFinite(w.end))
    : [];
}

async function waitForImageJob(jobId: string, state: TimelineState, signal: AbortSignal): Promise<{ path: string; width?: number; height?: number } | null> {
  const started = Date.now();
  while (!signal.aborted && Date.now() - started < IMAGE_MAX_WAIT_MS) {
    const { reports } = await trackGenerationProgress({ action: 'status', jobIds: [jobId] }, state);
    const report = reports[0];
    if (!report || report.status === 'failed' || report.status === 'not_found') return null;
    if (report.status === 'succeeded') {
      const result = report.results?.find((r) => r.path) ?? report.result;
      return result?.path ? { path: result.path, width: result.width, height: result.height } : null;
    }
    await sleep(IMAGE_POLL_MS, signal);
  }
  if (signal.aborted) void cancelImageJob(jobId).catch(() => false);
  return null;
}

function bundledBgm(doc: ProjectDoc, fps: number): MediaAsset | null {
  const track = AUDIO_ASSETS.find((asset) => asset.id === BGM_ID) ?? AUDIO_ASSETS.find((asset) => asset.category === 'music');
  if (!track) return null;
  const durationInFrames = Math.max(1, Math.round((track.durationInFrames / 30) * fps));
  const existing = doc.assets.find((asset) => asset.kind === 'audio' && asset.src === track.src);
  if (existing) return existing;
  const id = doc.assets.some((asset) => asset.id === track.id) ? `asset_${newId()}` : track.id;
  return { id, name: track.name, kind: 'audio', src: track.src, durationInFrames };
}

export function createBrowserDeps(host: ScriptToVideoHost, preflight: ScriptToVideoPreflight): ScriptToVideoDeps {
  const state = host.getState();
  const fps = state.fps;
  const doc = host.getDoc();
  return {
    fps,
    caps: preflight.caps,
    sequenceOrder: maxOrder(doc) + 1,
    titleTemplate: host.templates.find((tpl) => tpl.id === TITLE_TEMPLATE_ID),
    backgroundMusic: () => bundledBgm(host.getDoc(), fps),
    commit: (actions, label) => host.commands.batch(actions, label),
    async generateText(request, signal) {
      const { generateAgentText } = await import('../agent/client');
      return abortable(generateAgentText(request), signal);
    },
    async synthesizeVoice(request, signal) {
      try {
        const asset = await abortable(submitVoice({
          provider: 'edge', text: request.text, voiceId: request.voice, speed: request.speed, name: request.name,
        }, host.getState()), signal);
        const words = await fetchWords(typeof asset.props?.edgeWordsPath === 'string' ? asset.props.edgeWordsPath : undefined, signal);
        return { asset, words };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (/risk not acknowledged/i.test(message)) throw new VoiceNotAcknowledgedError(message);
        throw error;
      }
    },
    async searchStock(request, signal) {
      const { execStockTool } = await import('../agent/tools/stock-tools');
      const result = await abortable(execStockTool('search_stock_media', {
        query: request.query, kind: 'video', orientation: request.orientation, limitPerPlatform: 6,
      }, collectingContext(fps, [])), signal) as { results?: unknown[] };
      return (result.results ?? []).filter((r): r is StockCandidate => (
        !!r && typeof r === 'object' && typeof (r as StockCandidate).importUrl === 'string'
      ));
    },
    async importStock(candidate, name, signal) {
      const { execStockTool } = await import('../agent/tools/stock-tools');
      const sink: MediaAsset[] = [];
      await abortable(execStockTool('download_media', { url: candidate.importUrl, type: 'video', name }, collectingContext(fps, sink)), signal);
      const asset = sink[0];
      // Remote fallbacks (import-url could not cache the file) would break export: skip them.
      return asset && asset.src.startsWith('/media/') ? asset : null;
    },
    async generateImage(request, signal) {
      const current = host.getState();
      const outcome = await abortable(requestImage({
        ...(preflight.imageModel ? { model: preflight.imageModel as SubmitImageArgs['model'] } : {}),
        prompt: request.prompt, name: request.name, aspectRatio: request.aspect,
      }, current), signal);
      if (outcome.kind === 'assets') return outcome.assets[0] ?? null;
      const done = await waitForImageJob(outcome.job.jobId, current, signal);
      if (!done) return null;
      return {
        id: newId(), name: request.name, kind: 'image', src: done.path,
        durationInFrames: Math.round(fps * 3), width: done.width, height: done.height,
      };
    },
  };
}
