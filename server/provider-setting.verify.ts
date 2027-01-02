// provider-setting.verify.ts — enum provider settings: valid values agree
// exactly with their runtime sources (LLM presets, capabilities routing
// args, settings-UI route options, transcription provider ids) and parse
// states match what the readers actually do.
//   npx tsx server/provider-setting.verify.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PROVIDER_SETTINGS,
  parseProviderSetting,
  type ProviderSetting,
} from './provider-setting.ts';
import { KEY_NAMES, NON_SECRET_NAMES } from './keystore-names.ts';
import {
  DEFAULT_LLM_PROVIDER,
  LLM_PROVIDER_PRESETS,
  requireLlmProvider,
} from '../shared/llm-providers.ts';

const byName = new Map(PROVIDER_SETTINGS.map((setting) => [setting.name, setting]));
assert.equal(PROVIDER_SETTINGS.length, 6, 'six enum provider settings');
for (const setting of PROVIDER_SETTINGS) {
  // Every declared setting must be settable via settings/env seeding and
  // non-secret (server:check echoes invalid values, so a secret setting
  // would leak through the warning).
  assert.ok((KEY_NAMES as readonly string[]).includes(setting.name), `${setting.name} is a keystore name`);
  assert.ok(NON_SECRET_NAMES.has(setting.name), `${setting.name} is non-secret`);
  assert.equal(new Set(setting.validValues).size, setting.validValues.length, `${setting.name} values unique`);
  for (const raw of [undefined, '', '   ']) {
    assert.equal(parseProviderSetting(setting, raw).state, 'unset',
      `${setting.name} ${JSON.stringify(raw)} is unset (UI writes '' for no default)`);
  }
  assert.equal(parseProviderSetting(setting, 'auto').state, 'invalid',
    `${setting.name}=auto is not a value any reader accepts`);
}

// --- LLM_PROVIDER: ids imported from the presets, case-insensitive -------
const llm = byName.get('LLM_PROVIDER')!;
assert.deepEqual(llm.validValues, LLM_PROVIDER_PRESETS.map((preset) => preset.id),
  'LLM_PROVIDER valid ids are exactly the preset ids');
assert.ok(llm.validValues.includes(DEFAULT_LLM_PROVIDER), 'default provider is valid');
assert.deepEqual(parseProviderSetting(llm, ' OpenAI '), { state: 'valid', value: 'openai' },
  'LLM_PROVIDER trims + lowercases like normalizeLlmProvider');
assert.deepEqual(parseProviderSetting(llm, 'chatgpt'), { state: 'invalid', raw: 'chatgpt' });
assert.throws(() => requireLlmProvider('chatgpt'), /Unsupported LLM provider/,
  'the invalid value really does throw at the request boundary');

// --- PREFERRED_*: exact agreement with capabilities.ts CAP_PROVIDERS ------
// capabilities.ts is browser/agent code, so the lists are copied into
// provider-setting.ts and pinned here by parsing the source: any drift
// (a vendor added/renamed in routing) fails this verify instead of
// silently making server:check warn about a working value (or bless a
// dead one).
const capabilities = readFileSync(new URL('../src/agent/capabilities.ts', import.meta.url), 'utf8');
const capBlock = capabilities.match(/const CAP_PROVIDERS[\s\S]*?\n\};/)?.[0];
assert.ok(capBlock, 'CAP_PROVIDERS block found in capabilities.ts');
const preferredKeyBlock = capabilities.match(/const PREFERRED_KEY[\s\S]*?\n\};/)?.[0];
assert.ok(preferredKeyBlock, 'PREFERRED_KEY block found in capabilities.ts');
for (const cap of ['image', 'voice', 'video', 'music', 'transcription']) {
  const keyMatch: RegExpMatchArray | null = preferredKeyBlock.match(new RegExp(`^  ${cap}: '([A-Z_]+)',`, 'm'));
  assert.ok(keyMatch, `PREFERRED_KEY.${cap} found`);
  const setting: ProviderSetting = byName.get(keyMatch[1])!;
  assert.ok(setting, `${keyMatch[1]} is a declared provider setting`);
  const rows: string | undefined = capBlock.match(new RegExp(`^  ${cap}: \\[([\\s\\S]*?)^  \\],`, 'm'))?.[1];
  assert.ok(rows, `CAP_PROVIDERS.${cap} rows found`);
  const args: string[] = [...rows.matchAll(/arg: '([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(setting.validValues, args,
    `${setting.name} valid values exactly match CAP_PROVIDERS.${cap} args (same order)`);
}

// --- settings UI: every value it can write must be valid ------------------
// routeSelect prepends { value: '' } ("no default" → unset, asserted
// above); the explicit options must be a subset of the valid values
// (image route omits routing-only 'agy', so subset, not equality).
const settingsFields = readFileSync(
  new URL('../src/components/settings/settingsFields.ts', import.meta.url), 'utf8');
assert.ok(settingsFields.includes("{ value: '', label: defaultOptionLabel }"),
  'routeSelect still prepends the empty no-default option');
const uiSources = ['settingsSchema.ts', 'settingsMediaProviders.ts'].map((file) =>
  readFileSync(new URL(`../src/components/settings/${file}`, import.meta.url), 'utf8')).join('\n');
for (const setting of PROVIDER_SETTINGS.slice(1)) {
  const options = uiSources.match(
    new RegExp(`routeSelect\\('${setting.name}', \\[([\\s\\S]*?)\\](?:,|\\))`))?.[1];
  assert.ok(options, `settings UI routeSelect for ${setting.name} found`);
  const values = [...options.matchAll(/value: '([^']+)'/g)].map((match) => match[1]);
  assert.ok(values.length > 0, `${setting.name} UI options parsed`);
  for (const value of values) {
    assert.ok(setting.validValues.includes(value),
      `UI can write ${setting.name}=${value}, so it must be valid`);
  }
}

// --- transcription ids also live in src/transcript/types.ts ---------------
const transcriptTypes = readFileSync(new URL('../src/transcript/types.ts', import.meta.url), 'utf8');
const idBlock = transcriptTypes.match(/TRANSCRIPTION_PROVIDER_IDS = \[([\s\S]*?)\] as const/)?.[1];
assert.ok(idBlock, 'TRANSCRIPTION_PROVIDER_IDS found');
assert.deepEqual(
  byName.get('PREFERRED_TRANSCRIPTION_PROVIDER')!.validValues,
  [...idBlock.matchAll(/'([^']+)'/g)].map((match) => match[1]),
  'transcription valid values exactly match TRANSCRIPTION_PROVIDER_IDS',
);

// --- parse semantics match the exact-string readers ------------------------
const image = byName.get('PREFERRED_IMAGE_VENDOR')!;
assert.deepEqual(parseProviderSetting(image, 'fal'), { state: 'valid', value: 'fal' });
assert.deepEqual(parseProviderSetting(image, ' agy '), { state: 'valid', value: 'agy' },
  'preferred values trim like capabilities savedPref');
assert.equal(parseProviderSetting(image, 'Fal').state, 'invalid',
  'preferred values are case-sensitive (readers compare exact strings)');
assert.equal(parseProviderSetting(image, 'bogus-vendor').state, 'invalid');
const transcription = byName.get('PREFERRED_TRANSCRIPTION_PROVIDER')!;
assert.deepEqual(parseProviderSetting(transcription, 'local'), { state: 'valid', value: 'local' },
  "'local' is a real transcription choice (keystore exact-compares it)");

console.log('provider-setting.verify: ok');
