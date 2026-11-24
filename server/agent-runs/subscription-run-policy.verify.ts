import assert from 'node:assert/strict';
import { seedKeystore } from '../keystore.ts';
import { assertRunBackendRiskAcknowledged } from './subscription-run-policy.ts';

// Antigravity and Codex runs are refused until the Settings risk warning is accepted.
seedKeystore({ ANTIGRAVITY_RISK_ACK: '0', CODEX_RISK_ACK: '0' });
assert.throws(() => assertRunBackendRiskAcknowledged('antigravity'), /risk not acknowledged for Antigravity/);
assert.throws(() => assertRunBackendRiskAcknowledged('codex'), /risk not acknowledged for Codex/);
for (const backend of ['api', 'copilot', 'claude-code'] as const) {
  assert.doesNotThrow(() => assertRunBackendRiskAcknowledged(backend), `${backend} has no risk gate`);
}

seedKeystore({ ANTIGRAVITY_RISK_ACK: '1', CODEX_RISK_ACK: '0' });
assert.doesNotThrow(() => assertRunBackendRiskAcknowledged('antigravity'));
assert.throws(() => assertRunBackendRiskAcknowledged('codex'), /Codex/, 'acks are per backend');

seedKeystore({ ANTIGRAVITY_RISK_ACK: '1', CODEX_RISK_ACK: '1' });
assert.doesNotThrow(() => assertRunBackendRiskAcknowledged('codex'));

console.log('subscription-run-policy.verify: risk acknowledgement gate refuses unacknowledged Antigravity/Codex runs');
