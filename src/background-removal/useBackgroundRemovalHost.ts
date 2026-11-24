import { useEffect } from 'react';
import type { EditorCommands } from '../editor/store';
import type { TimelineState } from '../editor/types';
import { setBackgroundRemovalHost, type BackgroundRemovalHost } from './removalHost';
import { mountRemovalStatus } from './removalStatusMount';

/** Register the open editor as the removal commit target and mount the progress/Cancel overlay. */
export function useBackgroundRemovalHost(
  commands: Pick<EditorCommands, 'batch'>,
  stateRef: { current: TimelineState },
): void {
  useEffect(() => {
    const registered: BackgroundRemovalHost = { commands, getState: () => stateRef.current };
    setBackgroundRemovalHost(registered);
    mountRemovalStatus();
    return () => setBackgroundRemovalHost(null, registered);
  }, [commands, stateRef]);
}
