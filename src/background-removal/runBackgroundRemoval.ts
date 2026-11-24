/**
 * Orchestrates one background removal end to end: engine choice → MediaPipe
 * segmentation (video: streamed WebM alpha, image: PNG) → media-pool import
 * (alpha-preserving) → one-undo commit (optionally replacing the clip).
 */
import type { MediaAsset } from '../editor/types';
import { t } from '../i18n/locale';
import { importMedia } from '../media/upload';
import { showAppToast } from '../ui/appToast';
import { commitBackgroundRemoval, lockedTrackIds } from './commitRemoval';
import { chooseBackgroundRemovalEngine, type BackgroundRemovalEngineId } from './engines';
import { loadPersonSegmenter } from './personSegmenter';
import { getBackgroundRemovalHost, type BackgroundRemovalHost } from './removalHost';
import { BackgroundRemovalBusyError, runRemovalJob } from './removalJobs';
import {
  isRemovalCancelled, removalOutputMime, removalOutputName, removalSourceKind, throwIfRemovalCancelled,
} from './removalPlan';

export interface BackgroundRemovalSource {
  src: string;
  kind: string;
  name: string;
}

export interface BackgroundRemovalRequest {
  source: BackgroundRemovalSource;
  /** Swap this clip onto the new asset in the same undo step. */
  replaceItemId?: string;
  signal?: AbortSignal;
  /** Coarse English progress notes (agent tool status). */
  onNote?: (note: string) => void;
  preferredEngine?: BackgroundRemovalEngineId | 'auto';
}

export interface BackgroundRemovalOutcome {
  asset: MediaAsset;
  replacedItemId?: string;
  engine: BackgroundRemovalEngineId;
  fallbackReason?: string;
  kind: 'video' | 'image';
  width?: number;
  height?: number;
  framesProcessed?: number;
  codec?: string;
  hasAudio?: boolean;
}

export async function runBackgroundRemoval(
  host: BackgroundRemovalHost,
  request: BackgroundRemovalRequest,
): Promise<BackgroundRemovalOutcome> {
  const { source } = request;
  const kind = removalSourceKind(source.kind);
  if (!kind) throw new Error(`background removal supports video and image media, not ${source.kind}`);
  if (!source.src) throw new Error('media has no source file');
  // Progress/Cancel UI: mounted by useBackgroundRemovalHost (editor) and fed by the job store.
  return runRemovalJob(source.name, async ({ signal, report }) => {
    let lastNote = -1;
    const note = (percent: number, text: string) => {
      const bucket = Math.floor(percent / 10);
      if (bucket === lastNote) return;
      lastNote = bucket;
      request.onNote?.(text);
    };
    const choice = await chooseBackgroundRemovalEngine(request.preferredEngine);
    report('preparing');
    request.onNote?.('loading offline MediaPipe selfie segmenter');
    const segmenter = await loadPersonSegmenter(signal);
    const fps = host.getState().fps;
    let blob: Blob;
    let details: Partial<BackgroundRemovalOutcome> = {};
    if (kind === 'video') {
      const { removeVideoBackground } = await import('./removeVideoBackground');
      const result = await removeVideoBackground(source.src, {
        frameRate: fps,
        signal,
        segmenter,
        onFrame: (done, total) => {
          report('processing', done, total);
          note(Math.round((done / total) * 100), `background removal: frame ${done}/${total}`);
        },
      });
      blob = result.blob;
      details = {
        width: result.plan.output.width, height: result.plan.output.height,
        framesProcessed: result.framesProcessed, codec: result.codec, hasAudio: result.hasAudio,
      };
    } else {
      report('processing', 0, 1);
      const { removeImageBackground } = await import('./removeImageBackground');
      const result = await removeImageBackground(source.src, segmenter, signal);
      report('processing', 1, 1);
      blob = result.blob;
      details = { width: result.width, height: result.height, codec: 'png' };
    }
    report('saving', 0, 1);
    request.onNote?.('saving the cut-out to the media pool');
    const file = new File([blob], removalOutputName(source.name, kind), { type: removalOutputMime(kind) });
    const asset = await importMedia(file, fps, {
      preserveAlpha: true,
      onProgress: (ratio) => { if (!signal.aborted) report('saving', ratio, 1); },
    });
    throwIfRemovalCancelled(signal);
    const state = host.getState();
    const commit = commitBackgroundRemoval(host.commands, asset, fps, {
      replaceItemId: request.replaceItemId,
      items: state.items,
      lockedTracks: lockedTrackIds(state.tracks),
    });
    return {
      asset,
      ...(commit.replacedItemId ? { replacedItemId: commit.replacedItemId } : {}),
      engine: choice.engine,
      ...(choice.fallbackReason ? { fallbackReason: choice.fallbackReason } : {}),
      kind,
      ...details,
    };
  }, request.signal);
}

/**
 * Fire-and-forget entry for menus. Progress, failure and Cancel are shown by
 * the status overlay; only "busy" / "no editor" are toasted.
 */
export function startBackgroundRemoval(
  source: BackgroundRemovalSource,
  options: { replaceItemId?: string; host?: BackgroundRemovalHost | null } = {},
): void {
  const host = options.host ?? getBackgroundRemovalHost();
  if (!host) {
    showAppToast(t('去除背景失败：{error}', { error: 'editor not ready' }), { error: true });
    return;
  }
  runBackgroundRemoval(host, { source, replaceItemId: options.replaceItemId }).then(
    () => showAppToast(t('背景已去除，新素材已加入素材池')),
    (error: unknown) => {
      if (error instanceof BackgroundRemovalBusyError) showAppToast(t('已有去除背景任务正在进行'), { error: true });
      else if (!isRemovalCancelled(error)) console.warn('[background-removal]', error);
    },
  );
}
