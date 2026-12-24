interface StudioAnchor { left: number; right: number; bottom: number }
interface StudioViewport { width: number; height: number }

/** Fixed viewport coordinates, not the overflowing media-pool container. */
export function studioPopoverGeometry(anchor: StudioAnchor, viewport: StudioViewport, rtl: boolean) {
  const edge = 8;
  const width = Math.max(1, Math.min(420, viewport.width - edge * 2));
  const preferred = rtl ? anchor.right - width : anchor.left;
  const left = Math.max(edge, Math.min(preferred, viewport.width - width - edge));
  const top = Math.max(edge, Math.min(anchor.bottom + 6, viewport.height - 200));
  return { left, top, width, maxHeight: Math.max(1, viewport.height - top - edge) };
}
