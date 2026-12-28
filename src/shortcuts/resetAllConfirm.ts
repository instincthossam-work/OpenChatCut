/**
 * Two-step reset for all customized keyboard shortcuts (same pattern as the
 * delete confirms): "Reset all" wipes every custom binding at once with no
 * undo, so one stray click in the dialog header must not do it. First click
 * arms, a second click while armed resets and disarms.
 */
export function nextResetAllConfirm(
  armed: boolean,
): { armed: boolean; shouldReset: boolean } {
  return armed
    ? { armed: false, shouldReset: true }
    : { armed: true, shouldReset: false };
}
