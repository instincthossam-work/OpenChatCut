/**
 * Editor bridge for background removal. The media-pool menu has no editor
 * commands of its own, so the editor registers its live commands + state here
 * (see useBackgroundRemovalHost); the clip menu and agent tool pass theirs
 * directly. Kept free of React/UI imports so agent/server type-checks stay lean.
 */
import type { EditorCommands } from '../editor/store';
import type { TimelineState } from '../editor/types';

export interface BackgroundRemovalHost {
  commands: Pick<EditorCommands, 'batch'>;
  getState: () => TimelineState;
}

let host: BackgroundRemovalHost | null = null;

export function getBackgroundRemovalHost(): BackgroundRemovalHost | null {
  return host;
}

/** Register (or clear, when it is still the current one) the commit target. */
export function setBackgroundRemovalHost(next: BackgroundRemovalHost | null, previous?: BackgroundRemovalHost): void {
  if (next === null && previous && host !== previous) return;
  host = next;
}
