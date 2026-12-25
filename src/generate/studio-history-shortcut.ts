/**
 * Keyboard undo/redo for the motion studio's three histories (bulk
 * scene rewrites, whole-draft replacement, draft library). The global
 * Mod+Z belongs to the timeline, so the studio only claims the chord
 * while focus is inside its panel and outside a text field — typing
 * targets keep their native text undo. Which history answers is the
 * most recently touched one that can actually apply, so consecutive
 * Ctrl+Z presses walk back through mixed operations in the order
 * they happened (and redo replays the last undone first).
 */
export type StudioHistoryId = 'bulk' | 'draft' | 'library';
export type StudioHistoryAction = 'undo' | 'redo';

export interface StudioHistoryKey {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  /** Focus is in a text field/contentEditable: native undo wins. */
  typing: boolean;
}

/** Mod+Z = undo, Mod+Shift+Z / Mod+Y = redo; anything else is not ours. */
export function resolveStudioHistoryShortcut(
  event: StudioHistoryKey,
): StudioHistoryAction | null {
  if (event.typing || event.altKey) return null;
  // Exactly one modifier: Ctrl on Windows/Linux, Cmd on macOS.
  if (event.ctrlKey === event.metaKey) return null;
  // Physical code as fallback so an Arabic (or any non-Latin) keyboard
  // layout still maps the Z/Y positions.
  const key = event.key.toLowerCase();
  const isZ = key === 'z' || event.code === 'KeyZ';
  const isY = key === 'y' || event.code === 'KeyY';
  if (isZ) return event.shiftKey ? 'redo' : 'undo';
  if (isY && !event.shiftKey) return 'redo';
  return null;
}

/** Move `id` to the most-recent end of the touch order. */
export function touchStudioHistoryOrder(
  order: StudioHistoryId[], id: StudioHistoryId,
): StudioHistoryId[] {
  return [...order.filter((entry) => entry !== id), id];
}

/**
 * The history that should answer: most recently touched first, among
 * those currently able to apply. Falls back to a fixed order for a
 * history that somehow has steps without a recorded touch.
 */
export function pickStudioHistory(
  order: StudioHistoryId[],
  available: Record<StudioHistoryId, boolean>,
): StudioHistoryId | null {
  for (let i = order.length - 1; i >= 0; i -= 1) {
    if (available[order[i]]) return order[i];
  }
  const fallback: StudioHistoryId[] = ['bulk', 'draft', 'library'];
  return fallback.find((id) => available[id]) ?? null;
}
