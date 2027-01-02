// toggle-setting.verify.ts — accepted boolean spellings, canonicalization,
// and that every declared toggle is a real settable keystore name.
//   npx tsx server/toggle-setting.verify.ts
import assert from 'node:assert/strict';
import {
  TOGGLE_SETTINGS,
  canonicalizeToggleSetting,
  isToggleSetting,
  parseToggleSetting,
  toggleSettingEnabled,
} from './toggle-setting.ts';
import { KEY_NAMES, NON_SECRET_NAMES } from './keystore-names.ts';

for (const raw of ['1', 'true', 'TRUE', ' yes ', 'On']) {
  assert.equal(parseToggleSetting(raw).state, 'on', `${JSON.stringify(raw)} parses on`);
}
for (const raw of ['0', 'false', 'FALSE', ' no ', 'Off']) {
  assert.equal(parseToggleSetting(raw).state, 'off', `${JSON.stringify(raw)} parses off`);
}
for (const raw of [undefined, '', '   ']) {
  assert.equal(parseToggleSetting(raw).state, 'unset', `${JSON.stringify(raw)} is unset`);
}
for (const raw of ['2', 'enabled', 'y', 'ture']) {
  const parsed = parseToggleSetting(raw);
  assert.equal(parsed.state, 'invalid', `${JSON.stringify(raw)} is invalid, never guessed`);
  assert.equal(parsed.state === 'invalid' && parsed.raw, raw, 'invalid keeps the raw value');
}

// Canonicalization: recognized spellings become the UI's '1'/'0'; anything
// else (unset, invalid, non-toggle) passes through untouched.
assert.equal(canonicalizeToggleSetting('R2_ENABLED', 'false'), '0');
assert.equal(canonicalizeToggleSetting('R2_ENABLED', ' OFF '), '0');
assert.equal(canonicalizeToggleSetting('ANTIGRAVITY_RISK_ACK', 'true'), '1');
assert.equal(canonicalizeToggleSetting('R2_ENABLED', '1'), '1');
assert.equal(canonicalizeToggleSetting('R2_ENABLED', '0'), '0');
assert.equal(canonicalizeToggleSetting('R2_ENABLED', ''), '');
assert.equal(canonicalizeToggleSetting('R2_ENABLED', 'maybe'), 'maybe', 'invalid stays visible');
assert.equal(canonicalizeToggleSetting('LLM_PROVIDER', 'false'), 'false', 'non-toggle untouched');
assert.equal(isToggleSetting('R2_PRESIGN'), true);
assert.equal(isToggleSetting('LLM_PROVIDER'), false);

// Effective state: explicit value wins, unset/invalid keep the default.
for (const toggle of TOGGLE_SETTINGS) {
  assert.equal(toggleSettingEnabled(toggle, undefined), toggle.defaultOn, `${toggle.name} default`);
  assert.equal(toggleSettingEnabled(toggle, 'garbage'), toggle.defaultOn, `${toggle.name} invalid keeps default`);
  assert.equal(toggleSettingEnabled(toggle, 'yes'), true, `${toggle.name} yes is on`);
  assert.equal(toggleSettingEnabled(toggle, 'no'), false, `${toggle.name} no is off`);
  // Every declared toggle must be settable via settings/env seeding and
  // non-secret (server:check echoes invalid values, so a secret toggle
  // would leak through the warning).
  assert.ok((KEY_NAMES as readonly string[]).includes(toggle.name), `${toggle.name} is a keystore name`);
  assert.ok(NON_SECRET_NAMES.has(toggle.name), `${toggle.name} is non-secret`);
}

console.log('toggle-setting.verify: ok');
