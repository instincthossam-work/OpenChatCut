// Library / media-pool drops past the outermost lane (over the ruler or the empty
// space under the last row) open a new lane, CapCut-style. Drops onto a track row stay
// owned by TrackLane / CaptionTrackLane; this only handles what reaches the scroll area.
import { useState, type DragEvent } from 'react';
import type { EditorCommands } from '../../editor/store';
import type { TimelineState, TrackId } from '../../editor/types';
import { libraryDragLaneKind, parseLibraryDrag, type LibraryDragPayload } from '../../library/drag';
import { hasCompatibleMediaDrag, mediaAssetTrackKind, parseMediaAssetDrag } from '../../media/drag';
import { newTrackOrder, type ClipLaneKind } from './newTrackDrop';
import type { NewTrackZone } from './timelineUtil';

export interface NewTrackHint { kind: ClipLaneKind; zone: NewTrackZone }

const dragLaneKind = (event: DragEvent): ClipLaneKind | null => (
  hasCompatibleMediaDrag(event, 'video') ? 'video'
    : hasCompatibleMediaDrag(event, 'audio') ? 'audio'
      : libraryDragLaneKind(event)
);

const overTrackRow = (event: DragEvent) => event.target instanceof Element && !!event.target.closest('.cc-track-row');

interface NewTrackDropOptions {
  state: TimelineState;
  commands: EditorCommands;
  zoneFromClientY: (clientY: number, kind: ClipLaneKind) => NewTrackZone | null;
  frameFromClientX: (clientX: number) => number;
  applyLibraryToTrack: (payload: LibraryDragPayload, trackId: TrackId, startFrame: number, newTrack?: { order?: number }) => boolean;
}

export function useNewTrackDrop({ state, commands, zoneFromClientY, frameFromClientX, applyLibraryToTrack }: NewTrackDropOptions) {
  const [libraryHint, setLibraryHint] = useState<NewTrackHint | null>(null);
  const hintFor = (event: DragEvent): NewTrackHint | null => {
    if (overTrackRow(event)) return null;
    const kind = dragLaneKind(event);
    const zone = kind ? zoneFromClientY(event.clientY, kind) : null;
    return kind && zone ? { kind, zone } : null;
  };
  const onDragOver = (event: DragEvent) => {
    const hint = hintFor(event);
    setLibraryHint((current) => (current?.kind === hint?.kind && current?.zone === hint?.zone ? current : hint));
    if (!hint) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
  };
  const onDragLeave = (event: DragEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setLibraryHint(null);
  };
  const onDrop = (event: DragEvent) => {
    const hint = hintFor(event);
    setLibraryHint(null);
    if (!hint) return;
    event.preventDefault();
    event.stopPropagation();
    const newTrack = { order: newTrackOrder(state, hint.kind, hint.zone) };
    const startFrame = frameFromClientX(event.clientX);
    const assetId = parseMediaAssetDrag(event);
    if (assetId) {
      const asset = (state.assets ?? []).find((candidate) => candidate.id === assetId);
      if (asset && mediaAssetTrackKind(asset) === hint.kind) commands.addMediaItem(asset, { startFrame, newTrack });
      return;
    }
    const payload = parseLibraryDrag(event);
    if (payload) applyLibraryToTrack(payload, '', startFrame, newTrack);
  };
  return { libraryHint, onDragOver, onDragLeave, onDrop };
}
