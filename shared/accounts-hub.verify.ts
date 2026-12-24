// Accounts hub derivation: every account state from the same status objects
// the vendor pages read, including the risk-ack gate and the rule that an
// API-key Codex session is not a connected ChatGPT subscription.
import assert from 'node:assert/strict';
import {
  ACCOUNT_DEFINITIONS, connectedAccountCount, deriveAccountSummaries,
  type AccountStatusInput,
} from './accounts-hub.ts';

const none: AccountStatusInput = { claude: null, google: null, chatgpt: null, riskAcks: {} };
assert.deepEqual(deriveAccountSummaries(none).map((s) => s.state), ['error', 'error', 'error']);
assert.deepEqual(
  deriveAccountSummaries({ ...none, loading: { claude: true, google: true, chatgpt: true } }).map((s) => s.state),
  ['loading', 'loading', 'loading'],
);

const full: AccountStatusInput = {
  claude: { installed: true, version: '2.0.0', account: { loggedIn: true, email: 'a@b.c', subscriptionType: 'max', authMethod: 'oauth' } },
  google: { installed: true, version: '1.0.0', path: '/usr/bin/agy', supported: true, authenticated: true, account: { loggedIn: true, email: 'g@b.c', planType: 'pro' } },
  chatgpt: { installed: true, version: '0.9.0', account: { type: 'chatgpt', email: 'o@b.c', planType: 'plus' }, loginPending: false },
  riskAcks: {},
};
let summaries = deriveAccountSummaries(full);
assert.deepEqual(summaries.map((s) => s.state), ['connected', 'needs-ack', 'needs-ack']);
assert.equal(summaries[0].email, 'a@b.c');
assert.equal(summaries[1].plan, 'pro');
assert.equal(connectedAccountCount(summaries), 1);

summaries = deriveAccountSummaries({ ...full, riskAcks: { ANTIGRAVITY_RISK_ACK: '1', CODEX_RISK_ACK: '1' } });
assert.deepEqual(summaries.map((s) => s.state), ['connected', 'connected', 'connected']);
assert.equal(connectedAccountCount(summaries), 3);

// Missing CLIs, signed-out, unsupported, and API-key Codex are distinct states.
summaries = deriveAccountSummaries({
  claude: { installed: false, version: null, account: null },
  google: { installed: true, version: '0.1.0', path: '/usr/bin/agy', supported: false, authenticated: false, account: null },
  chatgpt: { installed: true, version: '0.9.0', account: { type: 'apiKey', email: null, planType: null }, loginPending: false },
  riskAcks: { ANTIGRAVITY_RISK_ACK: '1', CODEX_RISK_ACK: '1' },
});
assert.deepEqual(summaries.map((s) => s.state), ['not-installed', 'unsupported', 'not-connected']);

// Definitions stay routable to existing login flows and never carry secrets.
for (const def of ACCOUNT_DEFINITIONS) {
  assert.ok(def.settingsRoute.startsWith('llm/'), def.id);
  assert.ok(def.powers.length > 0, def.id);
  assert.ok(!/token|secret|password/i.test(JSON.stringify(Object.values(def))), def.id);
}
assert.equal(ACCOUNT_DEFINITIONS.find((d) => d.id === 'google')?.powers.includes('image'), true);

console.log('accounts-hub.verify: states, risk-ack gate, api-key exclusion, definitions OK');
