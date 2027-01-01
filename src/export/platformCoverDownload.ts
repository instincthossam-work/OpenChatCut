import type { ProjectDoc, TimelineState } from '../editor/types';
import { prepareBrowserRenderSnapshots } from '../agent/tools/renderSnapshotMedia';
import { downloadBlob } from './exportFiles';
import { platformBatchAssetsPlan } from './platformBatchAssets';
import {
  centerCropRect,
  clampCoverFrame,
  platformCoverPlan,
  type PlatformCoverPlan,
} from './platformCover';
import type { PlatformPresetId } from './platformPresets';

/**
 * Download the current preview frame as the platform cover image.
 *
 * The frame itself comes from the existing /render-still route (the same
 * Remotion still renderer behind the agent's view_timeline_frames), with
 * the same browser-snapshot preparation, so blob: import placeholders and
 * captions/effects render exactly as in the preview. This only resizes /
 * center-crops that still to the cover plan's size in a 2D canvas and
 * downloads it as JPEG — no second render path.
 */
export async function downloadPlatformCover(input: {
  state: TimelineState;
  project: ProjectDoc;
  base: string;
  selection: unknown;
  frame: number;
}): Promise<PlatformCoverPlan> {
  const { state, project, base, selection } = input;
  const plan = platformCoverPlan(base, selection, {
    width: state.width,
    height: state.height,
  });
  const image = await renderCoverStillImage(state, project, input.frame);
  const blob = await encodeCoverJpeg(image, plan);
  downloadBlob(blob, plan.filename);
  return plan;
}

export interface BatchCoverFailure {
  presetId: PlatformPresetId;
  filename: string;
  error: string;
}

export interface BatchCoverDownloadResult {
  downloaded: PlatformCoverPlan[];
  failed: BatchCoverFailure[];
}

/** Pause between sequential downloads so the browser treats them as
 * separate downloads instead of coalescing/blocking the burst. Note:
 * browsers may still ask the user for permission to download multiple
 * files from this site the first time. */
const BATCH_DOWNLOAD_DELAY_MS = 350;

/**
 * Batch version: render the preview still ONCE, then center-crop /
 * resize it per ticked platform and download each JPEG sequentially
 * under that platform's cover filename. A platform whose encode or
 * download throws does not stop the rest — it is collected in
 * `failed` so the caller can name it instead of silently swallowing
 * it. Only the still render itself failing rejects the whole call
 * (nothing could be produced). Empty / all-unknown selection resolves
 * with empty lists and renders nothing.
 */
export async function downloadPlatformCoversBatch(input: {
  state: TimelineState;
  project: ProjectDoc;
  base: string;
  selected: readonly unknown[];
  frame: number;
}): Promise<BatchCoverDownloadResult> {
  const { state, project, base, selected } = input;
  const { covers } = platformBatchAssetsPlan({
    base,
    selected,
    canvas: { width: state.width, height: state.height },
    cueCount: 0,
  });
  if (covers.length === 0) return { downloaded: [], failed: [] };
  const image = await renderCoverStillImage(state, project, input.frame);
  const downloaded: PlatformCoverPlan[] = [];
  const failed: BatchCoverFailure[] = [];
  for (const [index, entry] of covers.entries()) {
    if (index > 0) {
      await new Promise((resolve) => setTimeout(resolve, BATCH_DOWNLOAD_DELAY_MS));
    }
    try {
      downloadBlob(await encodeCoverJpeg(image, entry.plan), entry.plan.filename);
      downloaded.push(entry.plan);
    } catch (reason) {
      failed.push({
        presetId: entry.presetId,
        filename: entry.plan.filename,
        error: reason instanceof Error ? reason.message : String(reason),
      });
    }
  }
  return { downloaded, failed };
}

/** Render the preview frame once through /render-still and decode it. */
async function renderCoverStillImage(
  state: TimelineState,
  project: ProjectDoc,
  requestedFrame: number,
): Promise<HTMLImageElement> {
  const durationInFrames = state.items.reduce(
    (maximum, item) => Math.max(maximum, item.startFrame + item.durationInFrames),
    0,
  );
  const frame = clampCoverFrame(requestedFrame, durationInFrames);
  const timelineId = project.activeTimelineId;
  const prepared = await prepareBrowserRenderSnapshots({ state, project, timelineId });
  try {
    const response = await fetch('/render-still', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        state: prepared.state,
        frames: [frame],
        grid: false,
        fps: prepared.state.fps,
        ...(prepared.project ? { project: prepared.project, timelineId } : {}),
      }),
    });
    const data = (await response.json().catch(() => null)) as {
      frames?: { frame: number; base64: string }[];
      error?: string;
    } | null;
    const base64 = data?.frames?.[0]?.base64;
    if (!response.ok || !base64) {
      throw new Error(data?.error ?? `render-still failed (${response.status})`);
    }
    return await loadImage(`data:image/jpeg;base64,${base64}`);
  } finally {
    await prepared.cleanup();
  }
}

/** Center-crop / resize the rendered still to one cover plan as JPEG. */
async function encodeCoverJpeg(
  image: HTMLImageElement,
  plan: PlatformCoverPlan,
): Promise<Blob> {
  const crop = centerCropRect(
    image.naturalWidth,
    image.naturalHeight,
    plan.width,
    plan.height,
  );
  const canvas = document.createElement('canvas');
  canvas.width = plan.width;
  canvas.height = plan.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas 2d context unavailable');
  context.drawImage(
    image,
    crop.x, crop.y, crop.width, crop.height,
    0, 0, plan.width, plan.height,
  );
  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/jpeg', 0.92);
  });
  if (!blob) throw new Error('cover image encoding failed');
  return blob;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('cover frame decode failed'));
    image.src = src;
  });
}
