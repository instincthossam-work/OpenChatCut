/**
 * Pure commit of a finished background removal: add the alpha asset to the
 * media pool and, optionally, swap the source clip onto it — one batch, so a
 * single undo removes both.
 */
import type { AtomicAction } from '../editor/reduce';
import type { EditorCommands } from '../editor/store';
import type { MediaAsset, TimelineItem } from '../editor/types';
import { mediaAssetRelinkPatch } from '../media/mediaAssetRelink';

export const REMOVE_BACKGROUND_UNDO_LABEL = 'Remove background';

export function backgroundRemovalActions(
  asset: MediaAsset,
  durationFps: number,
  replaceItemId?: string,
): AtomicAction[] {
  const actions: AtomicAction[] = [{ type: 'addAsset', asset, durationFps }];
  if (replaceItemId) {
    actions.push({ type: 'relinkTimelineItem', id: replaceItemId, ...mediaAssetRelinkPatch(asset, durationFps) });
  }
  return actions;
}

export interface BackgroundRemovalCommit {
  assetId: string;
  replacedItemId?: string;
}

/**
 * Dispatch the commit as one history entry. Replacement is skipped (asset
 * still added) when the clip vanished, sits on a locked track, or is not a
 * relinkable visual clip any more.
 */
export function commitBackgroundRemoval(
  commands: Pick<EditorCommands, 'batch'>,
  asset: MediaAsset,
  durationFps: number,
  options: { replaceItemId?: string; items?: readonly TimelineItem[]; lockedTracks?: ReadonlySet<string> } = {},
): BackgroundRemovalCommit {
  const target = options.replaceItemId
    ? options.items?.find((item) => item.id === options.replaceItemId)
    : undefined;
  const replaceable = !!target
    && (target.kind === 'video' || target.kind === 'image')
    && !options.lockedTracks?.has(target.track);
  const replaceItemId = replaceable ? target.id : undefined;
  commands.batch(backgroundRemovalActions(asset, durationFps, replaceItemId), REMOVE_BACKGROUND_UNDO_LABEL);
  return { assetId: asset.id, ...(replaceItemId ? { replacedItemId: replaceItemId } : {}) };
}

/** Locked track ids of a timeline (the reducer refuses relinks there). */
export function lockedTrackIds(tracks: Record<string, { locked?: boolean } | undefined> | undefined): Set<string> {
  return new Set(Object.entries(tracks ?? {}).filter(([, track]) => track?.locked).map(([id]) => id));
}
