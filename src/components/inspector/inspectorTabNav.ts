// Inspector tab navigation. The tab row is laid out in document order and
// mirrors with the document, so in Arabic the left arrow is "next" and the
// right arrow is "previous". Vertical arrows never change meaning.
export type InspectorTab = 'basic' | 'video' | 'audio' | 'animation';

export function nextInspectorTab(
  current: InspectorTab,
  key: string,
  available: Record<InspectorTab, boolean>,
  direction: 'ltr' | 'rtl',
  order: readonly InspectorTab[],
): InspectorTab | null {
  const tabs = order.filter((tab) => available[tab]);
  const index = tabs.indexOf(current);
  if (key === 'Home') return tabs[0] ?? null;
  if (key === 'End') return tabs.at(-1) ?? null;
  const forward = direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  const backward = direction === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
  if (key === forward || key === 'ArrowDown') return tabs[(index + 1) % tabs.length] ?? null;
  if (key === backward || key === 'ArrowUp') return tabs[(index - 1 + tabs.length) % tabs.length] ?? null;
  return null;
}
