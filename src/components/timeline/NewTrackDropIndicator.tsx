// Drop-zone marker for "drag past the outermost lane → new lane" (clip drags and
// library/media drags). Drawn on the boundary where the new lane will be inserted.
import { theme } from '../../theme';
import type { TimelineState, TrackId } from '../../editor/types';
import { useT } from '../../i18n/locale';
import { clipLaneKind, newTrackBoundaryY } from './newTrackDrop';
import { HEADER_W, RULER_H, type Drag } from './timelineUtil';
import type { NewTrackHint } from './useNewTrackDrop';

export function NewTrackDropIndicator({ state, drag, libraryHint, rowHeightOf }: {
  state: TimelineState;
  drag: Drag | null;
  libraryHint: NewTrackHint | null;
  rowHeightOf: (id: TrackId) => number;
}) {
  const t = useT();
  const dragKind = drag?.mode === 'move' && drag.newTrack ? clipLaneKind(state, drag.baseTrack) : null;
  const hint: NewTrackHint | null = dragKind && drag?.newTrack ? { kind: dragKind, zone: drag.newTrack } : libraryHint;
  if (!hint) return null;
  const top = RULER_H + newTrackBoundaryY(state, rowHeightOf, hint.kind, hint.zone);
  return (
    <div
      aria-hidden
      className="cc-new-track-drop"
      data-new-track-zone={hint.zone}
      style={{ position: 'absolute', left: 0, right: 0, top: top - 2, height: 4, background: theme.accent, pointerEvents: 'none', zIndex: 25 }}
    >
      <span style={{
        position: 'absolute', left: HEADER_W + 8, top: hint.zone === 'above' ? -20 : 6,
        padding: '1px 8px', borderRadius: 3, fontSize: 11, whiteSpace: 'nowrap',
        background: theme.accent, color: theme.onAccent,
      }}
      >
        + {t('新建轨道')} · {t(hint.kind === 'audio' ? '音频 / 音乐轨道' : '视频轨道')}
      </span>
    </div>
  );
}
