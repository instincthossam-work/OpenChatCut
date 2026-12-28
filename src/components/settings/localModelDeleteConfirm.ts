/**
 * Two-step deletion for downloaded local models (same pattern as scenes /
 * versions / caption presets / chat history): an ASR model or model pack
 * can be hundreds of MB to GBs on disk, so a single stray click on
 * "Delete" must not throw the download away. First click arms that one
 * model, a second click on the same model deletes, arming another model
 * moves the arm without deleting the first.
 */
export function nextLocalModelDeleteConfirm(
  armedId: string | null,
  id: string,
): { armedId: string | null; shouldDelete: boolean } {
  return armedId === id
    ? { armedId: null, shouldDelete: true }
    : { armedId: id, shouldDelete: false };
}
