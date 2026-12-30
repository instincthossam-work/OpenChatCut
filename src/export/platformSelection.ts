import { platformPresetById, type PlatformPresetId } from './platformPresets';

/**
 * The one shared platform selection behind both pickers: the preview
 * safe-zone selector and the export dialog's platform preset selector.
 *
 * The storage key and stored values ('generic' or a preset id) are exactly
 * what the preview picker already wrote, so existing users keep their choice
 * with no migration. The export dialog maps 'generic' to its 'custom' option
 * at its own edge; storage never holds 'custom'.
 */
export const PLATFORM_SELECTION_KEY = 'cc.safeZonePlatform.v1';

export type PlatformSelection = PlatformPresetId | 'generic';

export const GENERIC_PLATFORM_SELECTION: PlatformSelection = 'generic';

// In-module listeners: both pickers share this module instance, and the
// preview stays mounted behind the export dialog, so a save in one picker
// must reach the other without a remount (localStorage 'storage' events
// never fire in the writing document).
const listeners = new Set<(selection: PlatformSelection) => void>();

export interface PlatformSelectionStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Unknown / missing / non-string values (older build, hand-edited storage)
 * fall back to generic instead of leaking into either picker. */
export function normalizePlatformSelection(raw: unknown): PlatformSelection {
  return typeof raw === 'string' && platformPresetById(raw)
    ? (raw as PlatformPresetId)
    : GENERIC_PLATFORM_SELECTION;
}

export function loadPlatformSelection(
  storage?: PlatformSelectionStorage,
): PlatformSelection {
  try {
    return normalizePlatformSelection(
      (storage ?? globalThis.localStorage)?.getItem(PLATFORM_SELECTION_KEY),
    );
  } catch {
    return GENERIC_PLATFORM_SELECTION;
  }
}

export function savePlatformSelection(
  selection: PlatformSelection | string,
  storage?: PlatformSelectionStorage,
): void {
  const next = normalizePlatformSelection(selection);
  try {
    (storage ?? globalThis.localStorage)?.setItem(PLATFORM_SELECTION_KEY, next);
  } catch {
    // Selection still applies for this session when storage is unavailable.
  }
  for (const listener of listeners) listener(next);
}

/** Notify when either picker changes the shared selection in this tab. */
export function subscribePlatformSelection(
  listener: (selection: PlatformSelection) => void,
): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
