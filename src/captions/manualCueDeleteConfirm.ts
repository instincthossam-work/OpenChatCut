/**
 * Two-step deletion for a single manual caption cue (same pattern as the
 * lane / scene / version / preset confirms): the cue row's Delete button
 * sits right next to Save, so one stray click must not throw away a typed
 * cue. First click arms that cue, a second click on the same cue deletes,
 * arming another cue moves the arm without deleting the first.
 */
export function nextManualCueDeleteConfirm(
  armedId: string | null,
  id: string,
): { armedId: string | null; shouldDelete: boolean } {
  return armedId === id
    ? { armedId: null, shouldDelete: true }
    : { armedId: id, shouldDelete: false };
}
