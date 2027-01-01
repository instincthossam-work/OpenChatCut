// Keyboard handling for the caption text fields.
//
// Enter saves and Escape cancels, but both keys also belong to an input method:
// while a composition is open (Chinese, Japanese, Korean, and any keyboard that
// composes diacritics) the Enter that confirms the composition arrives as a
// normal keydown. Acting on it saved half-typed text and dropped the editor.
export function isComposingKey(event: { nativeEvent: { isComposing?: boolean } }): boolean {
  return event.nativeEvent.isComposing === true;
}
