/**
 * Two-step uninstall for an installed extension pack (same pattern as the
 * marker / timeline / preset confirms): uninstalling removes the pack with
 * no undo, so the first click only arms that pack, a second click on the
 * same pack uninstalls, and arming another pack moves the arm without
 * uninstalling the first. The center expires the arm after 5 seconds and
 * clears it on tab switch so a forgotten arm can't uninstall later.
 */
export function nextExtensionUninstallConfirm(
  armedId: string | null,
  id: string,
): { armedId: string | null; shouldUninstall: boolean } {
  return armedId === id
    ? { armedId: null, shouldUninstall: true }
    : { armedId: id, shouldUninstall: false };
}
