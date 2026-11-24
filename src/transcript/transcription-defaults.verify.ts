// Transcription defaults for users who never chose a language or provider:
// no forced Chinese, Arabic offered everywhere, free local Whisper without a
// cloud key, per-provider language codes, and the Arabic auto tier.
import assert from 'node:assert/strict';
import {
  AUTO_TRANSCRIPTION_LANGUAGE, defaultTranscriptionProvider, providerTranscriptionLanguage,
  resolveTranscriptionLanguage,
} from '../../shared/transcription-language';
import { ASR_MODELS } from '../../shared/asr-models';
import { TRANSCRIPTION_SETTINGS_GROUP } from '../components/settings/settingsMediaProviders';
import { applyLiveKeyStatus } from '../agent/capabilities';
import { languageAutoTier } from './asr-language-tier';
import { chooseAsrConfig } from './deviceProfile';
import type { DeviceProfile } from './local-asr-types';

const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  },
});
const {
  preferredTranscriptionLanguage, preferredTranscriptionProvider, transcribePath,
  TRANSCRIPTION_LANGUAGE_KEY, TRANSCRIPTION_PROVIDER_KEY,
} = await import('./provider');

// ── language: unset → auto-detect (never zh); explicit choices untouched ──
assert.equal(AUTO_TRANSCRIPTION_LANGUAGE, 'auto');
assert.equal(resolveTranscriptionLanguage(undefined), 'auto');
assert.equal(resolveTranscriptionLanguage('  '), 'auto');
assert.equal(resolveTranscriptionLanguage(' ar '), 'ar');
assert.equal(resolveTranscriptionLanguage('zh'), 'zh', 'an explicit Chinese choice stays Chinese');
assert.equal(preferredTranscriptionLanguage(), 'auto', 'no saved language → auto-detect');
storage.set(TRANSCRIPTION_LANGUAGE_KEY, 'zh');
assert.equal(preferredTranscriptionLanguage(), 'zh');
storage.set(TRANSCRIPTION_LANGUAGE_KEY, 'ar');
assert.equal(preferredTranscriptionLanguage(), 'ar');

// ── provider: unset → AssemblyAI only when keyed, else free local Whisper ──
assert.equal(defaultTranscriptionProvider(false), 'local');
assert.equal(defaultTranscriptionProvider(true), 'assemblyai');
assert.equal(preferredTranscriptionProvider(), 'local', 'no key status yet → local');
applyLiveKeyStatus({ ASSEMBLYAI_API_KEY: { configured: false } });
assert.equal(preferredTranscriptionProvider(), 'local', 'no AssemblyAI key → local');
applyLiveKeyStatus({ ASSEMBLYAI_API_KEY: { configured: true } });
assert.equal(preferredTranscriptionProvider(), 'assemblyai', 'keyed AssemblyAI keeps its old default');
storage.set(TRANSCRIPTION_PROVIDER_KEY, 'openai');
assert.equal(preferredTranscriptionProvider(), 'openai', 'an explicit provider is never overridden');

// ── per-provider codes ──
assert.equal(providerTranscriptionLanguage('local', 'ar-EG'), 'ar', 'Whisper knows primary subtags only');
assert.equal(providerTranscriptionLanguage('groq', 'ar_EG'), 'ar');
assert.equal(providerTranscriptionLanguage('deepgram', 'ar-EG'), 'ar-EG', 'Deepgram takes regional tags');
assert.equal(providerTranscriptionLanguage('assemblyai', 'ar'), 'ar');
assert.equal(providerTranscriptionLanguage('elevenlabs', ''), 'auto');
assert.equal(providerTranscriptionLanguage('local', 'AUTO'), 'auto');

const originalFetch = globalThis.fetch;
try {
  for (const [provider, expected] of [['groq', 'ar'], ['deepgram', 'ar-EG']] as const) {
    let sent = '';
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url === '/media/uploads/ar.wav') return new Response(new Blob(['audio'], { type: 'audio/wav' }));
      sent = new URL(url, 'http://localhost').searchParams.get('language') ?? '';
      return Response.json({ text: '', words: [], utterances: [] });
    };
    await transcribePath('/media/uploads/master.mp4', undefined, { asrPath: '/media/uploads/ar.wav', languageCode: 'ar-EG' }, provider);
    assert.equal(sent, expected, `${provider} receives its own Arabic code`);
  }
} finally {
  globalThis.fetch = originalFetch;
}

// ── settings: every provider page offers Arabic and auto-detect, default auto ──
for (const page of TRANSCRIPTION_SETTINGS_GROUP.vendors) {
  const field = page.fields.find((candidate) => candidate.name === 'TRANSCRIPTION_LANGUAGE');
  assert.ok(field?.options, `${page.key} exposes the language picker`);
  const values = field.options.map((option) => option.value);
  assert.ok(values.includes('ar'), `${page.key} offers Arabic`);
  assert.ok(values.includes('auto'), `${page.key} offers auto-detect`);
  assert.equal(field.defaultLabel, '自动检测（auto）', `${page.key}: unset is shown as auto-detect`);
}
for (const model of ASR_MODELS) {
  assert.ok(!/\.en\b/.test(model.modelId), `${model.id} must be multilingual`);
  assert.match(model.language, /العربية/, `${model.id} is advertised as Arabic-capable`);
}

// ── local tier: Arabic / auto move up to Small only when Small is downloaded ──
const small = ASR_MODELS.find((model) => model.id === 'small')!;
const ready = new Set([small.modelId]);
assert.equal(languageAutoTier('ar', ready), 'small');
assert.equal(languageAutoTier('ar-EG', ready), 'small');
assert.equal(languageAutoTier('auto', ready), 'small');
assert.equal(languageAutoTier('ar', new Set()), undefined, 'never select a tier that is not downloaded');
assert.equal(languageAutoTier('en', ready), undefined, 'other languages keep the default tier');
const profile: DeviceProfile = { platform: 'win', webgpu: { available: false }, deviceMemoryGB: 8, hardwareConcurrency: 8 };
storage.set('cc.asrModel', '');
assert.equal(chooseAsrConfig(profile, languageAutoTier('ar', ready)).modelId, small.modelId);
assert.equal(chooseAsrConfig(profile).modelTier, 'base', 'without a language tier auto stays Base');
storage.set('cc.asrModel', 'base');
assert.equal(chooseAsrConfig(profile, languageAutoTier('ar', ready)).modelTier, 'base', 'explicit tier wins');

console.log('transcription-defaults.verify: auto-detect default, local without key, Arabic codes and tier ok');
