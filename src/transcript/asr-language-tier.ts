// Auto model tier per spoken language. The auto tier is Whisper Base: fast,
// and good enough for Chinese/English speech. Base garbles Arabic (dialectal
// Egyptian especially) and mis-detects it under auto-detect, while Small is
// markedly better and still runs on a weak laptop CPU. So when the user left
// the tier on auto, Arabic and auto-detect move up to Small — but only once
// Small is downloaded for an engine that will run it, never into a "model not
// downloaded" failure. An explicit tier choice is never overridden.
import { ASR_MODELS } from '../../shared/asr-models';
import { AUTO_TRANSCRIPTION_LANGUAGE } from '../../shared/transcription-language';
import type { AsrModelTier } from './local-asr-types';

const LANGUAGE_AUTO_TIER: Readonly<Record<string, AsrModelTier>> = {
  ar: 'small',
  [AUTO_TRANSCRIPTION_LANGUAGE]: 'small',
};

/** Primary language subtag, lowercase ('ar-EG' → 'ar'). */
function primaryLanguage(language: string | null | undefined): string {
  return (language ?? '').trim().toLowerCase().split(/[-_]/)[0] ?? '';
}

/**
 * The auto tier for `language` when it differs from the default, provided its
 * model is in `readyModelIds` (catalog model ids whose files are verified).
 */
export function languageAutoTier(
  language: string | null | undefined,
  readyModelIds: ReadonlySet<string>,
): AsrModelTier | undefined {
  const tier = LANGUAGE_AUTO_TIER[primaryLanguage(language)];
  const entry = tier ? ASR_MODELS.find((model) => model.id === tier) : undefined;
  return entry && readyModelIds.has(entry.modelId) ? entry.id : undefined;
}
