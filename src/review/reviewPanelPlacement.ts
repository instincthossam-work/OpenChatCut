/**
 * Placement for the review comments panel when it is opened from the toolbar
 * rather than from a click on the timeline.
 *
 * The panel used to be an absolutely positioned popover anchored to one
 * physical edge of its container. In Arabic the toolbar button sits near the
 * opposite edge, so the panel rendered at a negative x and most of it was
 * off-screen: the user could see an edge of it and nothing else. Placement is
 * now computed against the button and clamped inside the viewport, so the panel
 * is always fully reachable whichever direction the interface runs in.
 */
export interface PanelPlacement {
  anchorLeft: number;
  anchorBottom: number;
  panelWidth: number;
  panelHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  gap?: number;
  margin?: number;
}

export function placeReviewPanel(input: PanelPlacement): { left: number; top: number } {
  const gap = input.gap ?? 6;
  const margin = input.margin ?? 8;
  const maxLeft = Math.max(margin, input.viewportWidth - input.panelWidth - margin);
  const maxTop = Math.max(margin, input.viewportHeight - input.panelHeight - margin);
  return {
    left: Math.min(Math.max(margin, input.anchorLeft), maxLeft),
    top: Math.min(Math.max(margin, input.anchorBottom + gap), maxTop),
  };
}
