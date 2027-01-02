// provider-base-url.verify.ts — provider base URLs: the name list is
// exactly KEY_NAMES' *_BASE_URL entries plus ATLASCLOUD_API_BASE (so a new
// provider is covered automatically and LLM_BASE_URL_FORMAT, which is not
// a URL, stays out), and classification matches what consumers need
// (absolute http/https, no embedded credentials, http localhost valid).
//   npx tsx server/provider-base-url.verify.ts
import assert from 'node:assert/strict';
import {
  PROVIDER_BASE_URL_NAMES,
  PROVIDER_BASE_URL_REASON_LABELS,
  parseProviderBaseUrl,
} from './provider-base-url.ts';
import { KEY_NAMES, NON_SECRET_NAMES } from './keystore-names.ts';

// --- name list: derived from KEY_NAMES, pinned against drift ---------------
const expected = (KEY_NAMES as readonly string[]).filter(
  (name) => name.endsWith('_BASE_URL') || name === 'ATLASCLOUD_API_BASE',
);
assert.deepEqual(PROVIDER_BASE_URL_NAMES, expected,
  'base-url names are exactly KEY_NAMES *_BASE_URL + ATLASCLOUD_API_BASE, same order');
assert.ok(PROVIDER_BASE_URL_NAMES.includes('ATLASCLOUD_API_BASE'),
  'ATLASCLOUD_API_BASE is a base URL despite its spelling');
assert.ok(!PROVIDER_BASE_URL_NAMES.includes('LLM_BASE_URL_FORMAT'),
  'LLM_BASE_URL_FORMAT is a convention marker, not a URL — excluded');
assert.ok(PROVIDER_BASE_URL_NAMES.includes('LLM_BASE_URL'), 'generic LLM base URL covered');
assert.ok(PROVIDER_BASE_URL_NAMES.includes('LLM_OLLAMA_BASE_URL'), 'local provider covered');
assert.equal(new Set(PROVIDER_BASE_URL_NAMES).size, PROVIDER_BASE_URL_NAMES.length,
  'names unique');
// Values must never be echoed by server:check — not all names are
// non-secret. If this ever flips, revisit the warn message deliberately.
assert.ok(PROVIDER_BASE_URL_NAMES.some((name) => !NON_SECRET_NAMES.has(name)),
  'some base-url names are not NON_SECRET_NAMES, so values stay unprinted');
assert.ok(!NON_SECRET_NAMES.has('ELEVENLABS_BASE_URL'),
  'ELEVENLABS_BASE_URL specifically is not non-secret');
for (const label of Object.values(PROVIDER_BASE_URL_REASON_LABELS)) {
  assert.ok(label.length > 0, 'every invalid reason has an Arabic label');
}

// --- classification ---------------------------------------------------------
for (const raw of [undefined, '', '   ']) {
  assert.equal(parseProviderBaseUrl(raw).state, 'unset',
    `${JSON.stringify(raw)} is unset (UI writes '' for the built-in default)`);
}
for (const raw of [
  'https://api.openai.com/v1',
  'https://api.elevenlabs.io',
  'http://localhost:11434/v1', // Ollama: http on localhost is by design
  'http://127.0.0.1:1234/v1', // LMStudio
  'https://ark.ap-southeast.bytepluses.com/api/v3',
  '  https://api.openai.com/v1  ', // consumers trim surrounding space
]) {
  const parsed = parseProviderBaseUrl(raw);
  assert.equal(parsed.state, 'valid', `${raw} is valid`);
  if (parsed.state === 'valid') assert.equal(parsed.value, raw.trim());
}
const invalidCases: ReadonlyArray<readonly [string, string]> = [
  ['api.openai.com', 'no-scheme'],
  ['api.openai.com/v1', 'no-scheme'],
  ['//api.openai.com/v1', 'no-scheme'],
  ['localhost:11434/v1', 'no-scheme'], // host:port, not a scheme
  ['htps://api.elevenlabs.io', 'bad-scheme'],
  ['ftp://api.example.com', 'bad-scheme'],
  ['ws://api.example.com', 'bad-scheme'],
  ['https://user:secretpass@api.example.com/v1', 'credentials'],
  ['https://user@api.example.com/v1', 'credentials'],
  ['https://api .example.com/v1', 'unparseable'], // inner whitespace = typo
  ['https://', 'unparseable'],
];
for (const [raw, reason] of invalidCases) {
  const parsed = parseProviderBaseUrl(raw);
  assert.equal(parsed.state, 'invalid', `${raw} is invalid`);
  if (parsed.state === 'invalid') {
    assert.equal(parsed.reason, reason, `${raw} reason is ${reason}`);
    assert.ok(!JSON.stringify(parsed).includes('secretpass'),
      'parse result never carries the embedded credential');
  }
}

console.log('provider-base-url.verify: all checks passed ✓');
