/**
 * Two-step sign-out for subscription accounts (same pattern as local model
 * deletion / extension uninstall): signing out of Codex or the imported xAI
 * session means redoing the whole login flow (browser/device code or the
 * Grok CLI import), so a single stray click on "Sign out" must not throw
 * the session away. First click arms, a second click signs out, and the
 * arm expires after 5 seconds in the components that use this.
 */
export function nextLogoutConfirm(
  armed: boolean,
): { armed: boolean; shouldLogout: boolean } {
  return armed
    ? { armed: false, shouldLogout: true }
    : { armed: true, shouldLogout: false };
}
