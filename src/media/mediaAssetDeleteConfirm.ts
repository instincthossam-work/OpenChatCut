/**
 * Two-step deletion for a media-pool asset (same pattern as the skill /
 * extension / marker confirms): deleting an unused asset from its menu
 * removes it from the pool (and any linked timeline clips) with no undo
 * from that menu, so the first click only arms that asset, a second click
 * on the same asset deletes, and arming another asset moves the arm
 * without deleting the first. The panel expires the arm after 5 seconds
 * (and when the menu closes) so a forgotten arm can't delete later while
 * the menu stays open. Assets in use never reach this helper — they go
 * through the explicit delete dialog instead.
 */
export function nextMediaAssetDeleteConfirm(
  armedId: string | null,
  id: string,
): { armedId: string | null; shouldDelete: boolean } {
  return armedId === id
    ? { armedId: null, shouldDelete: true }
    : { armedId: id, shouldDelete: false };
}
