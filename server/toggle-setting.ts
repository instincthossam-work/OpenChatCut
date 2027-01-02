// Boolean settings toggles (R2 sync, diarization, risk acknowledgements…).
//
// The settings UI writes exactly '1' / '0', and every runtime reader compares
// against those two spellings (`=== '1'` for default-off acks, `!== '0'` for
// default-on switches). A hand-written env value in any other common spelling
// was therefore silently inverted or ignored: R2_ENABLED=false kept cloud
// sync ON, ANTIGRAVITY_RISK_ACK=true never acknowledged anything, and no
// check anywhere said so. This module is the single source of truth for the
// accepted spellings: the keystore canonicalizes recognized values to
// '1'/'0' when seeding from env and when saving, and server:check warns
// about values it cannot recognize (those keep the toggle's default).

export interface ToggleSetting {
  readonly name: string;
  /** Effective state when the setting is unset or unrecognized. */
  readonly defaultOn: boolean;
  /** Arabic label for server:check messages. */
  readonly label: string;
}

export const TOGGLE_SETTINGS: readonly ToggleSetting[] = [
  { name: 'R2_ENABLED', defaultOn: true, label: 'مزامنة R2 السحابية' },
  { name: 'R2_PRESIGN', defaultOn: true, label: 'رفع المتصفح المباشر لـR2 بروابط موقّعة' },
  { name: 'TRANSCRIPTION_DIARIZATION', defaultOn: true, label: 'تمييز المتحدثين في التفريغ الصوتي' },
  { name: 'ANTIGRAVITY_RISK_ACK', defaultOn: false, label: 'إقرار مخاطر Antigravity' },
  { name: 'CODEX_RISK_ACK', defaultOn: false, label: 'إقرار مخاطر Codex' },
  { name: 'EDGE_TTS_RISK_ACK', defaultOn: false, label: 'إقرار مخاطر Edge TTS' },
];

const TOGGLE_BY_NAME = new Map(TOGGLE_SETTINGS.map((toggle) => [toggle.name, toggle]));

const ON_SPELLINGS = new Set(['1', 'true', 'yes', 'on']);
const OFF_SPELLINGS = new Set(['0', 'false', 'no', 'off']);

export type ToggleParse =
  | { readonly state: 'unset' }
  | { readonly state: 'on' | 'off' }
  | { readonly state: 'invalid'; readonly raw: string };

/** Parse one raw toggle value. Blank/unset is its own state (the default
 *  applies); anything non-blank outside the accepted spellings is invalid
 *  and also falls back to the default — callers surface that, never guess. */
export function parseToggleSetting(raw: string | undefined): ToggleParse {
  const text = raw?.trim().toLowerCase() ?? '';
  if (!text) return { state: 'unset' };
  if (ON_SPELLINGS.has(text)) return { state: 'on' };
  if (OFF_SPELLINGS.has(text)) return { state: 'off' };
  return { state: 'invalid', raw: raw?.trim() ?? '' };
}

export function isToggleSetting(name: string): boolean {
  return TOGGLE_BY_NAME.has(name);
}

/** Canonical '1'/'0' for a recognized toggle value; the trimmed raw value
 *  unchanged for unset/invalid/non-toggle names, so an unrecognized value
 *  stays visible (and keeps today's default behaviour) instead of being
 *  silently rewritten to something the user did not write. */
export function canonicalizeToggleSetting(name: string, value: string): string {
  if (!TOGGLE_BY_NAME.has(name)) return value;
  const parsed = parseToggleSetting(value);
  if (parsed.state === 'on') return '1';
  if (parsed.state === 'off') return '0';
  return value;
}

/** Effective on/off for one toggle given its raw value. */
export function toggleSettingEnabled(toggle: ToggleSetting, raw: string | undefined): boolean {
  const parsed = parseToggleSetting(raw);
  if (parsed.state === 'on') return true;
  if (parsed.state === 'off') return false;
  return toggle.defaultOn;
}
