import type { ProjectDoc, TimelineState } from '../editor/types';
import { prepareBrowserRenderSnapshots } from '../agent/tools/renderSnapshotMedia';
import { downloadBlob } from './exportFiles';
import {
  centerCropRect,
  clampCoverFrame,
  platformCoverPlan,
  type PlatformCoverPlan,
} from './platformCover';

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
  const durationInFrames = state.items.reduce(
    (maximum, item) => Math.max(maximum, item.startFrame + item.durationInFrames),
    0,
  );
  const frame = clampCoverFrame(input.frame, durationInFrames);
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
    const image = await loadImage(`data:image/jpeg;base64,${base64}`);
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
    downloadBlob(blob, plan.filename);
    return plan;
  } finally {
    await prepared.cleanup();
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('cover frame decode failed'));
    image.src = src;
  });
}
