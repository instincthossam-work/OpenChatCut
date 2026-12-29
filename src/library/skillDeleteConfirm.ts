/**
 * Two-step deletion for a custom skill (same pattern as the marker /
 * timeline / preset confirms): deleting a custom skill throws away its
 * name, summary and body with no undo, so the first click only arms that
 * skill, a second click on the same skill deletes, and arming another
 * skill moves the arm without deleting the first. The panel expires the
 * arm after 5 seconds so a forgotten arm can't delete later.
 */
export function nextSkillDeleteConfirm(
  armedId: string | null,
  id: string,
): { armedId: string | null; shouldDelete: boolean } {
  return armedId === id
    ? { armedId: null, shouldDelete: true }
    : { armedId: id, shouldDelete: false };
}
