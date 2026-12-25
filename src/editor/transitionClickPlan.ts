import { reduce } from './reduce';
import type { TimelineState, TransitionType } from './types';

type TransitionClickPlan =
  | { ok: true; incomingItemId: string }
  | { ok: false; reason: 'target' | 'locked' | 'cut' };

/** Preflight the same pure reducer (including transition reconciliation) that
 * the actual click will use. The probe is never dispatched or persisted. */
export function planTransitionClick(state: TimelineState, type: TransitionType): TransitionClickPlan {
  const incoming = state.items.find((item) => item.id === state.selectedId);
  if (!incoming) return { ok: false, reason: 'target' };
  if (state.tracks?.[incoming.track]?.locked) return { ok: false, reason: 'locked' };
  let probeId = '__transition_click_probe__';
  while (state.transitions?.some((transition) => transition.id === probeId)) probeId += '_';
  const candidate = reduce(state, {
    type: 'addTransition', id: probeId, incomingItemId: incoming.id, transType: type,
  });
  if (!candidate.transitions?.some((transition) => transition.id === probeId)) {
    return { ok: false, reason: 'cut' };
  }
  return { ok: true, incomingItemId: incoming.id };
}
