/**
 * Two-step deletion for a manual caption lane (same pattern as scenes /
 * versions / caption presets / local models): deleting a lane throws away
 * every cue typed into it, with no undo, so a single stray click on
 * "Delete lane" must not do it. First click arms that lane, a second click
 * on the same lane deletes, arming another lane moves the arm without
 * deleting the first.
 */
export function nextManualLaneDeleteConfirm(
  armedId: string | null,
  id: string,
): { armedId: string | null; shouldDelete: boolean } {
  return armedId === id
    ? { armedId: null, shouldDelete: true }
    : { armedId: id, shouldDelete: false };
}
