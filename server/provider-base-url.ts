// Provider base URLs (*_BASE_URL + ATLASCLOUD_API_BASE).
//
// These are seeded from env into the keystore like any other setting, but
// nothing validated the values: LLM_OPENAI_BASE_URL=api.openai.com (no
// scheme) or ELEVENLABS_BASE_URL=htps://api.elevenlabs.io (typo'd scheme)
// passed server:check clean, then every provider request built on the
// value failed at use time (fetch throws on a relative/garbage URL) or
// went somewhere unintended. This module is the single source of truth
// server:check reports against — reporting only, no runtime behaviour
// change (nothing is normalized or rejected at seeding time).
//
// The name list is derived from KEY_NAMES so a future provider's
// *_BASE_URL is covered automatically; provider-base-url.verify.ts pins
// the derivation. ATLASCLOUD_API_BASE is the one base URL not spelled
// *_BASE_URL (consumed as `${base}/...` in key-probes/plugins, default
// https://api.atlascloud.ai/api/v1). LLM_BASE_URL_FORMAT is explicitly
// NOT a URL — it is the 'ai-sdk-prefix' convention marker (llm-config.ts)
// — and is excluded: it does not end in _BASE_URL, and the verify asserts
// it stays out. Every consumer concatenates paths onto the value or hands
// it to an SDK as an absolute base, so a relative value is never intended.
//
// http is valid, not a warning: local providers (Ollama/LMStudio) are
// http://localhost:… by design. Embedded credentials (user:pass@host)
// are invalid — no consumer reads them, they would leak into logs/URLs,
// and the value must never be echoed back (see below).
//
// Values are never printed by server:check: only some of these names are
// in NON_SECRET_NAMES (the LLM_* ones via presets, IMAGE/GEMINI/GROQ,
// ATLASCLOUD_API_BASE); the rest (ELEVENLABS_BASE_URL, WAVESPEED_BASE_URL,
// …) are treated as secret-adjacent config, so the check reports the name
// and the reason only.
import { KEY_NAMES } from './keystore-names.ts';

export const PROVIDER_BASE_URL_NAMES: readonly string[] = KEY_NAMES.filter(
  (name) => name.endsWith('_BASE_URL') || name === 'ATLASCLOUD_API_BASE',
);

export type ProviderBaseUrlInvalidReason =
  | 'no-scheme'
  | 'bad-scheme'
  | 'credentials'
  | 'unparseable';

/** Arabic explanation per reason, for server:check messages. */
export const PROVIDER_BASE_URL_REASON_LABELS: Readonly<Record<ProviderBaseUrlInvalidReason, string>> = {
  'no-scheme': 'من غير scheme (لازم تبدأ بـhttps:// أو http://)',
  'bad-scheme': 'الـscheme مش http/https (غلطة إملائية غالبًا)',
  credentials: 'فيها بيانات دخول مضمّنة (user:pass@) — شيلها، المفتاح بيتبعت لوحده',
  unparseable: 'مش URL صالح (مسافات أو تركيب غلط)',
};

export type ProviderBaseUrlParse =
  | { readonly state: 'unset' }
  | { readonly state: 'valid'; readonly value: string }
  | { readonly state: 'invalid'; readonly reason: ProviderBaseUrlInvalidReason };

const SCHEME_RE = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;

/** Classify one raw base-URL value. Blank is unset (the settings UI writes
 *  '' for "use the built-in default"). A valid value is an absolute
 *  http/https URL with a host and no embedded credentials; surrounding
 *  whitespace is trimmed the way consumers trim it, but whitespace inside
 *  the value is a typo, not something to silently encode. */
export function parseProviderBaseUrl(raw: string | undefined): ProviderBaseUrlParse {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return { state: 'unset' };
  if (/\s/.test(trimmed)) return { state: 'invalid', reason: 'unparseable' };
  const schemeMatch = SCHEME_RE.exec(trimmed);
  if (!schemeMatch) return { state: 'invalid', reason: 'no-scheme' };
  const scheme = schemeMatch[1].toLowerCase();
  // "localhost:11434/v1" / "api.example.com:8443" — the part before the
  // colon is a host and what follows is a port, not a scheme.
  if (/^\d/.test(trimmed.slice(schemeMatch[0].length))) {
    return { state: 'invalid', reason: 'no-scheme' };
  }
  if (scheme !== 'http' && scheme !== 'https') {
    return { state: 'invalid', reason: 'bad-scheme' };
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { state: 'invalid', reason: 'unparseable' };
  }
  if (!url.hostname) return { state: 'invalid', reason: 'unparseable' };
  if (url.username || url.password) return { state: 'invalid', reason: 'credentials' };
  return { state: 'valid', value: trimmed };
}
