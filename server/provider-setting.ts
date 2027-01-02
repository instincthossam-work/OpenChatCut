// Enum provider settings (LLM_PROVIDER + the PREFERRED_* routing picks).
//
// These are seeded from env into the keystore like any other setting, but
// nothing validated the values: LLM_PROVIDER=chatgpt passed server:check
// clean, then requireLlmProvider threw 'Unsupported LLM provider' at
// request time while other readers silently fell back to 'anthropic'; an
// unknown PREFERRED_*_VENDOR was silently ignored by routing (the agent
// asked/picked as if no default was set). This module is the single source
// of truth server:check reports against — reporting only, no runtime
// behaviour change (the request boundary already rejects a bad LLM
// provider, and routing already ignores a bad preferred vendor).
//
// LLM_PROVIDER's valid ids come from shared/llm-providers.ts presets
// (imported, never copied). The PREFERRED_* valid values are the exact
// tool-arg values in src/agent/capabilities.ts CAP_PROVIDERS; that file is
// browser/agent code (Vite-define globals, system-prompt building), so
// importing it into the server preflight would couple a deployment check
// to the agent prompt module. Instead the lists live here and
// provider-setting.verify.ts parses capabilities.ts (and the settings UI
// route options) and asserts exact agreement, so the copies cannot drift
// silently. The settings UI writes '' for "no default" (routeSelect) and
// only exact lowercase arg values otherwise; blank is therefore unset,
// never invalid. LLM_PROVIDER is case-insensitive (normalizeLlmProvider
// trims + lowercases); PREFERRED_* readers compare exact strings, so a
// differently-cased value really is ignored at runtime and must warn.
import { DEFAULT_LLM_PROVIDER, LLM_PROVIDER_PRESETS } from '../shared/llm-providers.ts';

export interface ProviderSetting {
  readonly name: string;
  /** Arabic label for server:check messages. */
  readonly label: string;
  readonly validValues: readonly string[];
  /** LLM_PROVIDER only: readers trim + lowercase before matching. */
  readonly caseInsensitive?: boolean;
  /** Arabic: what actually happens at runtime when the value is invalid. */
  readonly invalidEffect: string;
}

const PREFERRED_IGNORED =
  'هتتجاهل كأنها مش متظبطة — الوكيل هيسأل قبل أول استخدام (أو يختار بنفسه في الوضع التلقائي) ومفيش مزود مفضّل هيتفرض';

export const PROVIDER_SETTINGS: readonly ProviderSetting[] = [
  {
    name: 'LLM_PROVIDER',
    label: 'مزود نموذج المحادثة',
    validValues: LLM_PROVIDER_PRESETS.map((preset) => preset.id),
    caseInsensitive: true,
    invalidEffect:
      `طلبات النموذج هتترفض بـUnsupported LLM provider وقت الطلب، وقارئات تانية هترجع بصمت للافتراضي ${DEFAULT_LLM_PROVIDER}`,
  },
  {
    name: 'PREFERRED_IMAGE_VENDOR',
    label: 'المزود المفضّل لتوليد الصور',
    // CAP_PROVIDERS.image args, incl. 'agy' (routing-only; the settings UI
    // route select does not offer it, but env may legitimately set it).
    validValues: ['fal', 'gpt-image-2', 'nano-banana', 'image-01', 'wavespeed', 'byteplus', 'grok-imagine', 'agy'],
    invalidEffect: PREFERRED_IGNORED,
  },
  {
    name: 'PREFERRED_VOICE_VENDOR',
    label: 'المزود المفضّل للتعليق الصوتي',
    validValues: [
      'elevenlabs', 'doubao', 'minimax', 'inworld', 'fishaudio', 'speechify',
      'openai', 'gemini', 'mistral', 'cartesia', 'edge',
    ],
    invalidEffect: PREFERRED_IGNORED,
  },
  {
    name: 'PREFERRED_VIDEO_VENDOR',
    label: 'المزود المفضّل لتوليد الفيديو',
    validValues: ['ofox', 'fal', 'seedance2', 'kling', 'hailuo', 'grok-imagine-video', 'byteplus'],
    invalidEffect: PREFERRED_IGNORED,
  },
  {
    name: 'PREFERRED_MUSIC_VENDOR',
    label: 'المزود المفضّل للموسيقى',
    validValues: ['mureka', 'minimax', 'atlas', 'sonilo'],
    invalidEffect: PREFERRED_IGNORED,
  },
  {
    name: 'PREFERRED_TRANSCRIPTION_PROVIDER',
    label: 'المزود المفضّل للتفريغ الصوتي',
    validValues: ['assemblyai', 'local', 'openai', 'mistral', 'deepgram', 'groq', 'elevenlabs', 'cartesia'],
    invalidEffect:
      'هتتجاهل — تنفيذ التفريغ هيرجع للتلقائي (AssemblyAI لو مفتاحه موجود وإلا المحلي local) وتوجيه الوكيل هيتعامل كأن مفيش مفضّل',
  },
];

export type ProviderSettingParse =
  | { readonly state: 'unset' }
  | { readonly state: 'valid'; readonly value: string }
  | { readonly state: 'invalid'; readonly raw: string };

/** Parse one raw provider-setting value. Blank/unset is its own state (the
 *  settings UI writes '' for "no default"); a valid value is returned in
 *  its effective spelling (LLM_PROVIDER lowercased, as readers see it). */
export function parseProviderSetting(setting: ProviderSetting, raw: string | undefined): ProviderSettingParse {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return { state: 'unset' };
  const candidate = setting.caseInsensitive ? trimmed.toLowerCase() : trimmed;
  if (setting.validValues.includes(candidate)) return { state: 'valid', value: candidate };
  return { state: 'invalid', raw: trimmed };
}
