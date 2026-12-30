import {
  PLATFORM_PRESETS,
  platformPresetById,
  type PlatformPresetId,
} from './platformPresets';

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

// Longest first, so a future id that extends another ('youtube-shorts' vs
// 'youtube') strips whole instead of leaving a '-shorts' remainder.
const KNOWN_PLATFORM_SUFFIXES: readonly string[] = PLATFORM_PRESETS
  .map((preset) => `-${preset.id}`)
  .sort((a, b) => b.length - a.length);

/**
 * The video export file base for a platform selection: '<base>-<presetId>',
 * so exports for different platforms never overwrite or confuse each other.
 *
 * Generic / unknown selections return the base exactly as-is. When a preset
 * is selected, a trailing known preset suffix already on the base is
 * stripped first (repeatedly, so an already-stacked name heals instead of
 * growing): re-exporting or switching platforms replaces the suffix rather
 * than stacking '-tiktok-tiktok'. Only known preset ids strip — arbitrary
 * suffixes are part of the project name and stay. Matching is exact and
 * case-sensitive: preset ids are lowercase, so 'my-TikTok' is a project
 * name, not a suffix this feature wrote, and is preserved.
 */
export function platformVideoExportBase(base: string, selection: unknown): string {
  const selected = normalizePlatformSelection(selection);
  if (selected === GENERIC_PLATFORM_SELECTION) return base;
  let stem = base;
  for (;;) {
    const known = KNOWN_PLATFORM_SUFFIXES.find(
      (suffix) => stem.length > suffix.length && stem.endsWith(suffix),
    );
    if (!known) break;
    stem = stem.slice(0, -known.length);
  }
  return `${stem}-${selected}`;
}
