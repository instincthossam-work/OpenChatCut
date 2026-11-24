// Transcription language and provider defaults shared by the editor and the server.
//
// A user who never picked a language used to be pinned to Chinese ('zh'), and a
// user without any cloud key was pinned to AssemblyAI, so a fresh install could
// not transcribe at all and non-Chinese speech (Arabic, …) was decoded as Chinese.
// Explicit saved settings always win; these helpers only fill in what was never
// chosen.

/** Ask the engine to detect the spoken language itself. Every provider accepts it. */
export const AUTO_TRANSCRIPTION_LANGUAGE = 'auto';

/** Language used when the user never chose one. */
export const DEFAULT_TRANSCRIPTION_LANGUAGE = AUTO_TRANSCRIPTION_LANGUAGE;

/** The saved language, or the default when nothing usable was saved. */
export function resolveTranscriptionLanguage(saved: string | null | undefined): string {
  const value = (saved ?? '').trim();
  return value || DEFAULT_TRANSCRIPTION_LANGUAGE;
}

/**
 * Provider used when the user never chose one: AssemblyAI only once its key is
 * configured, otherwise the free on-device Whisper engine that needs no key.
 */
export function defaultTranscriptionProvider(hasAssemblyAiKey: boolean): 'assemblyai' | 'local' {
  return hasAssemblyAiKey ? 'assemblyai' : 'local';
}

/** Whisper-family engines know languages only by their primary subtag (ar, not ar-EG). */
const PRIMARY_SUBTAG_PROVIDERS: ReadonlySet<string> = new Set(['local', 'openai', 'groq', 'cartesia']);

/**
 * The language code one provider accepts for a saved language. Region subtags
 * (ar-EG, pt-BR) reach Whisper engines as their primary subtag; the other
 * providers receive the saved code unchanged. Empty → auto-detect.
 */
export function providerTranscriptionLanguage(provider: string, language: string | null | undefined): string {
  const value = resolveTranscriptionLanguage(language);
  if (value.toLowerCase() === AUTO_TRANSCRIPTION_LANGUAGE) return AUTO_TRANSCRIPTION_LANGUAGE;
  return PRIMARY_SUBTAG_PROVIDERS.has(provider) ? value.split(/[-_]/)[0]!.toLowerCase() : value;
}
