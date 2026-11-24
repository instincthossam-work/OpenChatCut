// CapCut-style "new track" drop zone: dragging a clip (or a library/media item) past
// the outermost lane of its kind opens a fresh lane there on drop. Video lanes stack
// above audio (the repo's caption → video → audio order), so "above" a video group is
// a new top overlay lane and "below" it is a new bottom lane; audio mirrors that.
// Pure geometry + state so the pointer machine and its verify share one source.
import { moveTimelineSelectionByDelta } from '../../captions/captionGroupMove';
import type { CaptionSelectionRef } from '../../captions/captionSelection';
import { reduce } from '../../editor/reduce';
import { timelineTrackIds, trackKind, type TimelineState, type TrackId, type TrackKind } from '../../editor/types';
import type { NewTrackZone } from './timelineUtil';

/** Lane kinds that hold clips (caption lanes hold cues, never dragged clips). */
export type ClipLaneKind = Extract<TrackKind, 'video' | 'audio'>;

export function clipLaneKind(state: TimelineState, track: TrackId): ClipLaneKind | null {
  const kind = trackKind(state, track);
  return kind === 'video' || kind === 'audio' ? kind : null;
}

/** `track.create` order for a new lane at the top/bottom edge of its kind group
 * (video orders count bottom-up, audio/caption top-down — see placeTrack). */
export function newTrackOrder(state: TimelineState, kind: ClipLaneKind, zone: NewTrackZone): number {
  const count = timelineTrackIds(state).filter((id) => trackKind(state, id) === kind).length;
  if (kind === 'video') return zone === 'above' ? count : 0;
  return zone === 'above' ? 0 : count;
}

function kindGroupSpan(state: TimelineState, rowHeightOf: (id: TrackId) => number, kind: ClipLaneKind) {
  let y = 0;
  let top: number | null = null;
  let bottom = 0;
  for (const id of timelineTrackIds(state)) {
    const height = rowHeightOf(id);
    if (trackKind(state, id) === kind) {
      top ??= y;
      bottom = y + height;
    }
    y += height;
  }
  return top === null ? null : { top, bottom };
}

/**
 * Pointer `y` (px from the top of the first track row; negative = over the ruler) →
 * the new-lane zone when it is past the outermost `kind` lane, else null.
 */
export function newTrackZoneAt(
  state: TimelineState,
  rowHeightOf: (id: TrackId) => number,
  y: number,
  kind: ClipLaneKind,
): NewTrackZone | null {
  const span = kindGroupSpan(state, rowHeightOf, kind);
  if (!span) return null;
  if (y < span.top) return 'above';
  if (y >= span.bottom) return 'below';
  return null;
}

/** Boundary y (px from the top of the first track row) where the new lane will appear. */
export function newTrackBoundaryY(
  state: TimelineState,
  rowHeightOf: (id: TrackId) => number,
  kind: ClipLaneKind,
  zone: NewTrackZone,
): number {
  const span = kindGroupSpan(state, rowHeightOf, kind);
  if (!span) return 0;
  return zone === 'above' ? span.top : span.bottom;
}

/**
 * Release of a clip drag into the new-lane zone: the lane and the move are ONE
 * timeline state (one `setFullState` → one undo step restores both). Returns null
 * when the move is refused, so no empty lane is left behind.
 */
export function moveSelectionToNewTrack(
  state: TimelineState,
  itemIds: readonly string[],
  captionSelections: readonly CaptionSelectionRef[],
  deltaFrames: number,
  baseTrack: TrackId,
  zone: NewTrackZone,
  newTrackId: TrackId,
): TimelineState | null {
  const kind = clipLaneKind(state, baseTrack);
  if (!kind || state.tracks?.[baseTrack]?.locked) return null;
  const withTrack = reduce(state, {
    type: 'track.create',
    track: { id: newTrackId, kind },
    order: newTrackOrder(state, kind, zone),
  });
  const next = moveTimelineSelectionByDelta(
    withTrack,
    itemIds,
    captionSelections,
    deltaFrames,
    { from: baseTrack, to: newTrackId },
  );
  return next === withTrack || !next.items.some((item) => item.track === newTrackId) ? null : next;
}
