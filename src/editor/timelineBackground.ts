// Base layer of the timeline composition. The checkerboard marks empty canvas in
// the editor preview only: an opaque render (server MP4/ProRes, browser export,
// stills) gets a black base like any NLE, and transparent renders keep none.
export const PREVIEW_GRID = 'repeating-conic-gradient(#242424 0% 25%, #1c1c1c 0% 50%) 50% / 40px 40px';

export function timelineBackground(transparent: boolean | undefined, isRendering: boolean): string | undefined {
  if (transparent) return undefined;
  return isRendering ? '#000' : PREVIEW_GRID;
}
