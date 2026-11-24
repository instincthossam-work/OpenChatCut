// Run-time policy for subscription CLI backends that is not shared with the
// API path: the Terms-of-Service risk acknowledgement gate and Antigravity's
// live model limits.
import type { LlmProvider } from '../../shared/llm-providers';
import {
  MODEL_CAPABILITY_OVERRIDES_KEY,
  parseModelCapabilityOverrides,
  resolveAntigravityModelCapabilities,
  resolveModelCapabilities,
  type ModelBackend,
  type ModelCapabilities,
} from '../../shared/model-capabilities';
import { getKey, type KeyName } from '../keystore';

const RISK_ACK_KEYS: Partial<Record<ModelBackend, { key: KeyName; label: string }>> = {
  antigravity: { key: 'ANTIGRAVITY_RISK_ACK', label: 'Antigravity' },
  codex: { key: 'CODEX_RISK_ACK', label: 'Codex' },
};

/** Refuse a run until the user accepted the backend's risk warning in Settings. */
export function assertRunBackendRiskAcknowledged(backend: ModelBackend): void {
  const gate = RISK_ACK_KEYS[backend];
  if (gate && getKey(gate.key) !== '1') {
    throw new Error(`Terms of service risk not acknowledged for ${gate.label}. Please review and acknowledge in Settings.`);
  }
}

/** Prefer the limits agy reports for the model; fall back to the bundled catalog. */
export async function resolveAntigravityRunCapabilities(
  provider: LlmProvider,
  modelId: string,
): Promise<ModelCapabilities> {
  const overrides = parseModelCapabilityOverrides(getKey(MODEL_CAPABILITY_OVERRIDES_KEY));
  const target = { backend: 'antigravity' as const, provider, modelId };
  const facts = await (await import('../antigravity/client')).antigravityModelFacts(modelId)
    .catch(() => null);
  if (!facts) return resolveModelCapabilities(target, overrides);
  return resolveAntigravityModelCapabilities(
    target,
    {
      contextWindowTokens: facts.contextWindowTokens,
      maxInputTokens: facts.maxInputTokens,
      maxOutputTokens: facts.maxOutputTokens,
      supportsTools: facts.supportsTools,
      supportsVision: facts.supportsVision,
      reasoningEfforts: facts.supportedReasoningEfforts,
    },
    overrides,
  );
}
