/**
 * Two-step deletion for a whole timeline/sequence tab (same pattern as the
 * scene / version / preset / cue confirms): the tab's × sits right next to
 * the sequence name, so one stray click must not throw away an entire
 * sequence with all its clips. First click arms that timeline, a second
 * click on the same timeline deletes, arming another timeline moves the
 * arm without deleting the first.
 */
export function nextTimelineDeleteConfirm(
  armedId: string | null,
  id: string,
): { armedId: string | null; shouldDelete: boolean } {
  return armedId === id
    ? { armedId: null, shouldDelete: true }
    : { armedId: id, shouldDelete: false };
}
