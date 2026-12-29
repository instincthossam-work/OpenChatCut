/**
 * Two-step confirm for settings resets that wipe user customization with no
 * undo (same pattern as deletion / sign-out): "Reset to recommended" in the
 * performance pane drops every manual override, the semantic-search sampling
 * "Reset defaults" overwrites the saved sampling config, and "Clear override"
 * in the model capability editor drops every capability override for the
 * model. A single stray click must not throw that tuning away. First click
 * arms, a second click resets, and the arm expires after 5 seconds in the
 * components that use this.
 */
export function nextResetConfirm(
  armed: boolean,
): { armed: boolean; shouldReset: boolean } {
  return armed
    ? { armed: false, shouldReset: true }
    : { armed: true, shouldReset: false };
}
