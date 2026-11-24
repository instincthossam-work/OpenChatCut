// CapCut-style "add on top" placement for overlays (motion-graphic templates,
// lower thirds, titles, counters). Adding one from the library must land OVER the
// picture at the playhead — on the lowest free video lane above the main content —
// not appended to the end of V1. Pure: the command builder turns the plan into
// one undoable add (plus a staged track.create when a new lane is needed).
import { timelineTrackIds, trackKind, type TimelineState, type TrackId } from './types';

export type OverlayPlacement =
  | { track: TrackId; startFrame: number; newTrack?: undefined }
  | { track?: undefined; startFrame: number; newTrack: true };

function usableLane(state: TimelineState, track: TrackId): boolean {
  const flags = state.tracks?.[track];
  return !flags?.locked && !flags?.hidden;
}

function laneFree(state: TimelineState, track: TrackId, startFrame: number, durationInFrames: number): boolean {
  const end = startFrame + durationInFrames;
  return !state.items.some((item) => item.track === track
    && item.startFrame < end
    && item.startFrame + item.durationInFrames > startFrame);
}

/**
 * Where an overlay of `durationInFrames` added at `playheadFrame` goes.
 * - empty timeline: V1 at frame 0 (unchanged behaviour);
 * - otherwise: the lowest unlocked, visible video lane ABOVE the lowest video lane
 *   that holds content, free for [playhead, playhead + duration);
 * - none free: a new video lane on top (`newTrack`).
 */
export function planOverlayPlacement(
  state: TimelineState,
  durationInFrames: number,
  playheadFrame: number,
): OverlayPlacement {
  const videoBottomUp = timelineTrackIds(state)
    .filter((id) => trackKind(state, id) === 'video')
    .reverse();
  if (!state.items.length) {
    const v1 = videoBottomUp[0];
    return v1 && usableLane(state, v1) ? { track: v1, startFrame: 0 } : { startFrame: 0, newTrack: true };
  }
  const startFrame = Number.isFinite(playheadFrame) ? Math.max(0, Math.round(playheadFrame)) : 0;
  const duration = Math.max(1, Math.round(Number.isFinite(durationInFrames) ? durationInFrames : 1));
  const mainIndex = videoBottomUp.findIndex((id) => state.items.some((item) => item.track === id));
  // No picture yet (audio-only project): any video lane is "above the content".
  const candidates = mainIndex < 0 ? videoBottomUp : videoBottomUp.slice(mainIndex + 1);
  const track = candidates.find((id) => usableLane(state, id) && laneFree(state, id, startFrame, duration));
  return track ? { track, startFrame } : { startFrame, newTrack: true };
}
