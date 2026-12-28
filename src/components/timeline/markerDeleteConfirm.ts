/**
 * Two-step deletion for a timeline marker (same pattern as the timeline /
 * scene / cue confirms): the marker editor's delete button sits right next
 * to "Done", so one stray click must not throw away the marker with its
 * note, color and duration. First click arms that marker, a second click
 * on the same marker deletes, arming another marker moves the arm without
 * deleting the first.
 */
export function nextMarkerDeleteConfirm(
  armedId: string | null,
  id: string,
): { armedId: string | null; shouldDelete: boolean } {
  return armedId === id
    ? { armedId: null, shouldDelete: true }
    : { armedId: id, shouldDelete: false };
}
