import type { CaptionAnchor, CaptionsData } from './types';

/**
 * One-click lift of bottom-anchored captions above a platform's bottom
 * danger band (TikTok/Reels/Shorts buttons + caption text).
 *
 * Geometry, matching renderStyles.containerStyle: a bottom-anchored caption
 * block sits with its base at 8% of frame height, and a positive
 * offsetYRatio moves it UP (containerStyle negates it into translateY).
 * The platform presets' safeArea.bottom is 8–41% for vertical surfaces
 * (Telegram's caption-below-media insets are the shallowest; Pinterest's
 * published 790px bottom safe-zone margin is the deepest), so
 * the default caption base (8%) is inside the covered band. Lifting means
 * raising offsetYRatio until the base clears safeArea.bottom plus a small
 * margin: offsetYRatio = safeBottom + margin − base.
 */
export const CAPTION_BASE_BOTTOM_RATIO = 0.08;
export const CAPTION_SAFE_LIFT_MARGIN_RATIO = 0.02;

const roundedRatio = (value: number): number => Math.round(value * 10_000) / 10_000;

/** offsetYRatio a bottom caption needs so its base clears the danger band. */
export function requiredCaptionSafeLiftOffsetY(safeBottomRatio: number): number {
  return roundedRatio(safeBottomRatio + CAPTION_SAFE_LIFT_MARGIN_RATIO - CAPTION_BASE_BOTTOM_RATIO);
}

/** Unset anchor renders as bottom-center (containerStyle default). */
export function isBottomCaptionAnchor(anchor: CaptionAnchor | undefined): boolean {
  return anchor === undefined || anchor === 'bottom' || anchor.startsWith('bottom-');
}

export interface CaptionSafeLiftResult {
  /** Patch for the normal updateCaptions path; null when nothing moves. */
  patch: Partial<CaptionsData> | null;
  /** Distinct bottom placements raised by this lift. */
  lifted: number;
  /** Distinct bottom placements already at/above the safe line (never lowered). */
  alreadySafe: number;
  /** Distinct placements anchored top/middle — left untouched, reported. */
  skippedNotBottom: number;
  requiredOffsetYRatio: number;
}

type Placement =
  | { kind: 'layout' }
  | { kind: 'entry'; id: string }
  | { kind: 'slot'; id: string };

/**
 * The distinct placement sources the renderer actually uses, in lanes.ts
 * precedence (manual slot → per-entry anchor → shared captions.layout).
 * Single-lane policy renders every lane at the shared layout, so per-entry
 * anchors are not placements there. Invisible entries never render.
 */
function effectivePlacements(captions: CaptionsData): Placement[] {
  if (!captions.sourceEntries?.length) return [{ kind: 'layout' }];
  const visible = captions.sourceEntries.filter((entry) => entry.visible !== false);
  if (!visible.length) return [];
  const policy = captions.layoutPolicy;
  if (policy?.mode === 'single-lane') return [{ kind: 'layout' }];
  const placements: Placement[] = [];
  const seen = new Set<string>();
  const add = (placement: Placement) => {
    const key = placement.kind === 'layout' ? 'layout' : `${placement.kind}:${placement.id}`;
    if (seen.has(key)) return;
    seen.add(key);
    placements.push(placement);
  };
  for (const entry of visible) {
    const slot = policy?.mode === 'manual-slots' && entry.slotId
      ? policy.slots.find((candidate) => candidate.id === entry.slotId)
      : undefined;
    if (slot) add({ kind: 'slot', id: slot.id });
    else if (entry.anchor) add({ kind: 'entry', id: entry.id });
    else add({ kind: 'layout' });
  }
  return placements;
}

/**
 * Raise every bottom-anchored placement of one caption set above
 * `safeBottomRatio` (a platform preset's safeArea.bottom). Placements
 * already higher stay exactly where they are; top/middle placements are
 * counted as skipped, never moved silently.
 */
export function liftCaptionsAboveSafeArea(
  captions: CaptionsData,
  safeBottomRatio: number,
): CaptionSafeLiftResult {
  const required = requiredCaptionSafeLiftOffsetY(safeBottomRatio);
  const result: CaptionSafeLiftResult = {
    patch: null, lifted: 0, alreadySafe: 0, skippedNotBottom: 0,
    requiredOffsetYRatio: required,
  };
  const patch: Partial<CaptionsData> = {};

  for (const placement of effectivePlacements(captions)) {
    const current = placement.kind === 'layout'
      ? captions.layout
      : placement.kind === 'entry'
        ? captions.sourceEntries?.find((entry) => entry.id === placement.id)
        : captions.layoutPolicy?.mode === 'manual-slots'
          ? captions.layoutPolicy.slots.find((slot) => slot.id === placement.id)
          : undefined;
    if (!isBottomCaptionAnchor(current?.anchor)) {
      result.skippedNotBottom += 1;
      continue;
    }
    const currentOffsetY = Number.isFinite(current?.offsetYRatio) ? current!.offsetYRatio! : 0;
    if (currentOffsetY + 1e-9 >= required) {
      result.alreadySafe += 1;
      continue;
    }
    result.lifted += 1;
    if (placement.kind === 'layout') {
      patch.layout = {
        ...captions.layout,
        anchor: captions.layout?.anchor ?? 'bottom-center',
        offsetYRatio: required,
      };
    } else if (placement.kind === 'entry') {
      patch.sourceEntries = (patch.sourceEntries ?? captions.sourceEntries)?.map((entry) =>
        entry.id === placement.id ? { ...entry, offsetYRatio: required } : entry);
    } else if (captions.layoutPolicy?.mode === 'manual-slots') {
      const policy = patch.layoutPolicy?.mode === 'manual-slots'
        ? patch.layoutPolicy
        : captions.layoutPolicy;
      patch.layoutPolicy = {
        ...policy,
        slots: policy.slots.map((slot) =>
          slot.id === placement.id ? { ...slot, offsetYRatio: required } : slot),
      };
    }
  }

  if (result.lifted > 0) result.patch = patch;
  return result;
}
