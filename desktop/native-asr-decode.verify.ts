// Per-language whisper.cpp decoding: Arabic gets the Egyptian prompt and its
// tuned search, every other language keeps the exact server requests the worker
// sent before, the CLI fallback keeps timestamp decoding (no -nt) everywhere,
// and server fields / CLI flags encode the same options.
import assert from 'node:assert/strict';
import {
  EGYPTIAN_ARABIC_PROMPT,
  nativeAsrDecodeOptions,
  whisperCliArgs,
  whisperCliDecodeArgs,
  whisperServerArgs,
  whisperServerDecodeFields,
  whisperServerForm,
  whisperServerText,
} from './native-asr-decode';
import { whisperLanguage } from './native-asr-utils';

// ── language mapping (regional tags used to become 'ar-') ──
assert.equal(whisperLanguage('ar'), 'ar');
assert.equal(whisperLanguage('ar-EG'), 'ar');
assert.equal(whisperLanguage('AR_eg'), 'ar');
assert.equal(whisperLanguage('pt-BR'), 'pt');
assert.equal(whisperLanguage('zh-Hans'), 'zh');
assert.equal(whisperLanguage('en-US'), 'en');
assert.equal(whisperLanguage('haw'), 'haw', 'three-letter whisper codes survive');
assert.equal(whisperLanguage(''), 'auto');
assert.equal(whisperLanguage('auto'), 'auto');
assert.equal(whisperLanguage(undefined), 'auto');

// ── option selection per language ──
const arabic = nativeAsrDecodeOptions('ar');
assert.equal(arabic.prompt, EGYPTIAN_ARABIC_PROMPT);
assert.deepEqual(nativeAsrDecodeOptions('ar-EG'), arabic, 'regional Arabic is Arabic');
for (const language of ['en', 'zh', 'ru', 'it', 'pt', 'fr', 'auto', '', undefined]) {
  assert.deepEqual(nativeAsrDecodeOptions(language), {}, `${String(language)} keeps whisper.cpp defaults`);
}
assert.match(EGYPTIAN_ARABIC_PROMPT, /النهارده/);
assert.match(EGYPTIAN_ARABIC_PROMPT, /تيك توك/);
assert.ok(EGYPTIAN_ARABIC_PROMPT.split(/\s+/).length <= 60, 'prompt stays well under whisper\'s 224-token prompt budget');
assert.doesNotMatch(EGYPTIAN_ARABIC_PROMPT, /[\u064B-\u0652]/, 'no tashkeel: captions are written without it');

// ── server fields and CLI flags ──
assert.deepEqual(whisperServerDecodeFields({}), []);
assert.deepEqual(whisperCliDecodeArgs({}), []);
const full = {
  prompt: '  مرحبا  ', carryInitialPrompt: true, beamSize: 5, bestOf: 3, maxContext: 64,
  temperatureInc: 0.4, suppressNonSpeech: true,
};
assert.deepEqual(whisperServerDecodeFields(full), [
  ['prompt', 'مرحبا'], ['carry_initial_prompt', 'true'], ['beam_size', '5'], ['best_of', '3'],
  ['max_context', '64'], ['temperature_inc', '0.4'], ['suppress_nst', 'true'],
]);
assert.deepEqual(whisperCliDecodeArgs(full), [
  '--prompt', 'مرحبا', '--carry-initial-prompt', '-bs', '5', '-bo', '3', '-mc', '64', '-tpi', '0.4', '-sns',
]);
assert.deepEqual(whisperCliDecodeArgs({ temperatureInc: 0 }), ['-nf'], 'no fallback on the CLI');
assert.deepEqual(whisperServerDecodeFields({ temperatureInc: 0 }), [['temperature_inc', '0']]);
assert.deepEqual(whisperServerDecodeFields({ prompt: '   ', carryInitialPrompt: true }), [], 'blank prompt is dropped, carry needs a prompt');
assert.deepEqual(whisperServerDecodeFields({ beamSize: 0, bestOf: 1.5, maxContext: -1, temperatureInc: 2 }), [], 'invalid numbers are dropped');

// ── the worker's full requests ──
assert.deepEqual(whisperServerArgs('/m.bin', 4321), ['-m', '/m.bin', '--host', '127.0.0.1', '--port', '4321', '-t', '8']);
// -nt (no-timestamp decoding) drops whole sentences in long audio, so the CLI
// fallback keeps timestamps for every language; only an explicit
// keepTimestamps: false (benchmarking the old behaviour) passes it.
const defaultCli = ['-m', '/m.bin', '-f', '/a.wav', '-t', '8', '-l', 'en', '-ml', '20', '-sow', '-ojf', '-of', '/a.wav'];
assert.deepEqual(whisperCliArgs('/m.bin', '/a.wav', 'en', true, nativeAsrDecodeOptions('en')), defaultCli, 'English CLI keeps timestamps');
assert.deepEqual(whisperCliArgs('/m.bin', '/a.wav', 'en', false, {}), [...defaultCli, '-ng']);
for (const language of ['en', 'zh', 'ru', 'fr', 'auto']) {
  assert.ok(!whisperCliArgs('/m.bin', '/a.wav', language, true, nativeAsrDecodeOptions(language)).includes('-nt'),
    `${language}: no -nt on the CLI fallback`);
}
assert.deepEqual(
  whisperCliArgs('/m.bin', '/a.wav', 'en', true, { keepTimestamps: false }),
  ['-m', '/m.bin', '-f', '/a.wav', '-t', '8', '-l', 'en', '-ml', '20', '-sow', '-ojf', '-nt', '-of', '/a.wav'],
  'an explicit keepTimestamps: false still reproduces the old -nt request',
);
const arabicCli = whisperCliArgs('/m.bin', '/a.wav', 'ar', true, arabic);
assert.equal(arabic.keepTimestamps, true, 'Arabic decodes with timestamp tokens');
assert.ok(!arabicCli.includes('-nt'), '-nt (no-timestamp decoding drops whole sentences) is gone for Arabic');
assert.deepEqual(arabicCli.slice(0, 14), [...defaultCli.slice(0, 7), 'ar', ...defaultCli.slice(8)]);
assert.ok(arabicCli.includes('--prompt'));
assert.deepEqual(whisperServerDecodeFields({ keepTimestamps: true }), [], 'the server always decodes with timestamps');
assert.deepEqual(whisperCliDecodeArgs({ keepTimestamps: true }), []);

const englishForm = whisperServerForm(new Blob(['x']), 'en', nativeAsrDecodeOptions('en'));
assert.deepEqual([...englishForm.keys()], ['file', 'response_format', 'language'], 'English server request unchanged');
assert.deepEqual([...whisperServerForm(new Blob(['x']), 'auto', {}).keys()], ['file', 'response_format'], 'auto sends no language');
const arabicForm = whisperServerForm(new Blob(['x']), 'ar', arabic);
assert.equal(arabicForm.get('language'), 'ar');
assert.equal(arabicForm.get('prompt'), EGYPTIAN_ARABIC_PROMPT);

assert.equal(whisperServerText({ segments: [{ text: ' أهلاً ' }, { text: '' }, { text: 'يا جماعة' }] }), 'أهلاً\nيا جماعة');
assert.equal(whisperServerText({}), '');

console.log('native-asr-decode.verify: Arabic tuning isolated, CLI keeps timestamps for every language, server/CLI encodings agree');
