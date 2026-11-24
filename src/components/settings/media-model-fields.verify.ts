import assert from 'node:assert/strict';
import { SETTINGS_CATEGORIES, isModelField, selectOptionLabel } from './settingsSchema';
import { VOICE_SETTINGS_GROUP, routeConfigured } from './settingsMediaProviders';
import type { KeyStatusResponse, SettingsField } from './settingsFields';

/** Media generation models are free text with suggestions, never a locked
 *  <select>: a vendor model released after the suggestion list was written has
 *  to stay reachable from settings (issue #136). */
const MEDIA_MODEL_FIELDS = [
  'MINIMAX_IMAGE_MODEL',
  'MINIMAX_VIDEO_MODEL',
  'MINIMAX_MUSIC_MODEL',
  'ATLASCLOUD_MUSIC_MODEL',
  'ELEVENLABS_TTS_MODEL',
  'MINIMAX_TTS_MODEL',
  'SPEECHIFY_TTS_MODEL',
] as const;

const byName = new Map<string, SettingsField>();
for (const category of SETTINGS_CATEGORIES) {
  for (const group of category.groups) {
    for (const page of group.vendors) {
      for (const field of page.fields) byName.set(field.name, field);
    }
  }
}

for (const name of MEDIA_MODEL_FIELDS) {
  const field = byName.get(name);
  assert.ok(field, `${name} is missing from the settings schema`);
  assert.equal(field.kind, 'text', `${name} must stay free text so an unlisted model id can be saved`);
  assert.ok(field.options && field.options.length > 0, `${name} lost its suggested model ids`);
  // Dropping defaultLabel would take the field out of the model value channel
  // and stop echoing the model already configured on the server.
  assert.ok(field.defaultLabel, `${name} must keep its default model label`);
  assert.ok(isModelField(field), `${name} must stay on the model value channel`);
  assert.ok(field.note, `${name} must tell the user any model id is accepted`);
}

// Suggestions are model ids, not translated copy.
for (const name of MEDIA_MODEL_FIELDS) {
  for (const option of byName.get(name)?.options ?? []) {
    assert.equal(option.label, option.value, `${name} suggestion ${option.value} must not need translation`);
  }
}

// Default voice-vendor dropdown: keyless Edge TTS is configured only by an accepted
// risk warning ('1'), the same rule as server/keystore.ts computeCaps. Unticking
// stores '0', which the key channel still reports as configured.
const voiceRoute = VOICE_SETTINGS_GROUP.route;
assert.ok(voiceRoute && voiceRoute.name === 'PREFERRED_VOICE_VENDOR', 'voice group lost its default vendor dropdown');
const edgeOption = voiceRoute.options?.find((option) => option.value === 'edge');
assert.ok(edgeOption, 'Edge TTS is missing from the default voice vendor dropdown');
const edgeStatus = (ack?: string): KeyStatusResponse => ({
  keys: ack === undefined ? {} : { EDGE_TTS_RISK_ACK: { configured: true, source: 'runtime' } },
  caps: {},
  models: ack === undefined ? {} : { EDGE_TTS_RISK_ACK: ack },
});
const edgeLabel = (ack?: string): string => selectOptionLabel(edgeStatus(ack), voiceRoute, edgeOption);
assert.equal(routeConfigured(edgeStatus(), 'edge'), false, 'missing Edge risk acknowledgement is not configured');
assert.equal(routeConfigured(edgeStatus('0'), 'edge'), false, "unticked Edge risk acknowledgement ('0') is not configured");
assert.equal(routeConfigured(edgeStatus('1'), 'edge'), true, "accepted Edge risk acknowledgement ('1') is configured");
assert.equal(routeConfigured(null, 'edge'), false, 'no key status yet is not configured');
assert.notEqual(edgeLabel(), edgeLabel('1'), 'missing acknowledgement gets the not-configured label');
assert.equal(edgeLabel('0'), edgeLabel(), "'0' is labelled exactly like a missing acknowledgement");
assert.equal(edgeLabel('1'), selectOptionLabel(null, { ...voiceRoute, name: 'EDGE_TTS_VOICE' }, edgeOption),
  "'1' shows the plain provider label");

console.log(`mediaModelFields.check: ok (${MEDIA_MODEL_FIELDS.length} media model fields are configurable; Edge route gated on risk ack)`);
