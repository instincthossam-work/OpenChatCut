// Arrow-key navigation for the inspector tab row, kept out of the component so
// it can be tested without React. The row is mirrored in a right-to-left
// interface, so Left/Right have to follow the layout, not the key legend:
// in Arabic ArrowRight walks back through the tabs the user sees.
export type InspectorTabId = 'basic' | 'video' | 'audio' | 'animation';

export function nextInspectorTab(
  current: InspectorTabId,
  key: string,
  tabs: readonly InspectorTabId[],
  /** Right-to-left interface: the tab row is mirrored, so the arrows are too. */
  rtl = false,
): InspectorTabId | null {
  if (tabs.length === 0) return null;
  const index = tabs.indexOf(current);
  if (key === 'Home') return tabs[0] ?? null;
  if (key === 'End') return tabs.at(-1) ?? null;
  // Up/Down always step forward/back through the list; Left/Right follow the
  // layout, so a mirrored row swaps them.
  const forward = key === 'ArrowDown' || key === (rtl ? 'ArrowLeft' : 'ArrowRight');
  const backward = key === 'ArrowUp' || key === (rtl ? 'ArrowRight' : 'ArrowLeft');
  if (forward) return tabs[(index + 1) % tabs.length] ?? null;
  if (backward) return tabs[(index - 1 + tabs.length) % tabs.length] ?? null;
  return null;
}
