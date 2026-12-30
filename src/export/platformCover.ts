import { platformPresetById, type PlatformPresetId } from './platformPresets';
import {
  GENERIC_PLATFORM_SELECTION,
  normalizePlatformSelection,
  platformVideoExportBase,
} from './platformSelection';

/**
 * Cover (thumbnail) plan for the export dialog's video tab.
 *
 * The cover is the current preview frame rendered through the existing
 * /render-still route (the same still renderer the agent's frame tool
 * uses) — this module only decides the pure parts: target size, the
 * center-crop source rectangle, and the file name. A selected platform
 * preset fixes the size to the preset's delivery size (e.g. 1080×1920)
 * and the name to '<base>-<presetId>-cover.jpg' via
 * platformVideoExportBase, so the cover sits next to the video export it
 * belongs to. Generic / unknown selections keep the canvas size and
 * '<base>-cover.jpg'.
 */
export interface PlatformCoverPlan {
  width: number;
  height: number;
  filename: string;
  presetId: PlatformPresetId | null;
}

export interface CoverCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const FALLBACK_CANVAS = { width: 1920, height: 1080 };

function saneDimension(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 2
    ? Math.round(value)
    : fallback;
}

export function platformCoverPlan(
  base: string,
  selection: unknown,
  canvas: { width: number; height: number },
): PlatformCoverPlan {
  const selected = normalizePlatformSelection(selection);
  const preset = selected === GENERIC_PLATFORM_SELECTION
    ? null
    : platformPresetById(selected);
  const width = preset
    ? preset.width
    : saneDimension(canvas?.width, FALLBACK_CANVAS.width);
  const height = preset
    ? preset.height
    : saneDimension(canvas?.height, FALLBACK_CANVAS.height);
  return {
    width,
    height,
    filename: `${platformVideoExportBase(base, selection)}-cover.jpg`,
    presetId: preset?.id ?? null,
  };
}

/**
 * Center-crop rectangle (in source pixels) that fills the target aspect
 * without distortion: the longer source axis is trimmed symmetrically.
 * Same aspect returns the full frame.
 */
export function centerCropRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): CoverCropRect {
  const sw = saneDimension(sourceWidth, FALLBACK_CANVAS.width);
  const sh = saneDimension(sourceHeight, FALLBACK_CANVAS.height);
  const tw = saneDimension(targetWidth, sw);
  const th = saneDimension(targetHeight, sh);
  const sourceAspect = sw / sh;
  const targetAspect = tw / th;
  if (sourceAspect > targetAspect) {
    const width = Math.max(1, Math.round(sh * targetAspect));
    return { x: Math.round((sw - width) / 2), y: 0, width, height: sh };
  }
  if (sourceAspect < targetAspect) {
    const height = Math.max(1, Math.round(sw / targetAspect));
    return { x: 0, y: Math.round((sh - height) / 2), width: sw, height };
  }
  return { x: 0, y: 0, width: sw, height: sh };
}

/** Keep the requested preview frame inside the timeline (last frame max). */
export function clampCoverFrame(frame: unknown, durationInFrames: number): number {
  const last = Number.isFinite(durationInFrames)
    ? Math.max(0, Math.floor(durationInFrames) - 1)
    : 0;
  const requested = typeof frame === 'number' && Number.isFinite(frame)
    ? Math.floor(frame)
    : 0;
  return Math.min(Math.max(0, requested), last);
}
