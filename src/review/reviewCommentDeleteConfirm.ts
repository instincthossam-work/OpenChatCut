/**
 * Two-step deletion for a review comment (same pattern as scenes /
 * versions / caption presets / local models): deleting a comment also
 * throws away its replies, with no undo, and the trash icon sits right
 * next to Reply/Resolve. First click arms that comment, a second click
 * on the same comment deletes, arming another comment moves the arm
 * without deleting the first.
 */
export function nextReviewCommentDeleteConfirm(
  armedId: string | null,
  id: string,
): { armedId: string | null; shouldDelete: boolean } {
  return armedId === id
    ? { armedId: null, shouldDelete: true }
    : { armedId: id, shouldDelete: false };
}
