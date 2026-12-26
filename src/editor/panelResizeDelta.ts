/**
 * Panel dividers report a pointer (or arrow-key) delta along their own axis, and
 * the layout applies it to the size of the panel the divider belongs to.
 *
 * A vertical divider only keeps that meaning while the grid runs left to right:
 * in Arabic the whole shell mirrors, so the panel sits on the other side of its
 * divider and a movement to the right has to shrink it instead of growing it.
 * A horizontal divider is unaffected — height does not mirror.
 */
export function panelResizeDelta(
  physicalDelta: number,
  orientation: 'vertical' | 'horizontal',
  direction: 'ltr' | 'rtl',
): number {
  if (orientation === 'horizontal') return physicalDelta;
  // `0 - delta` rather than `-delta`: negating zero yields -0, which a strict
  // comparison reports as a different value from 0.
  return direction === 'rtl' ? 0 - physicalDelta : physicalDelta;
}
