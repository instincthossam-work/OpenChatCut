import type { AntigravityAgentModel } from '../../../shared/antigravity-agent';
import { modelValue, type SelectOption } from './settingsSchema';
import type { FieldCtx } from './settingsVendorPane';

function selectedAntigravityModel(ctx: FieldCtx): AntigravityAgentModel | undefined {
  const selectedId = ctx.values.ANTIGRAVITY_MODEL ?? modelValue(ctx.status, 'ANTIGRAVITY_MODEL');
  return ctx.antigravity.models.find((model) => model.id === selectedId)
    ?? (selectedId ? undefined : ctx.antigravity.models.find((model) => model.isDefault));
}

/** Antigravity reports a flat list of supported efforts and no per-model default. */
export function antigravityReasoningOptions(ctx: FieldCtx, defaultLabel: string): readonly SelectOption[] {
  const model = selectedAntigravityModel(ctx);
  return [
    { value: '', label: defaultLabel },
    ...(model?.supportedReasoningEfforts.map((effort) => ({ value: effort, label: effort })) ?? []),
  ];
}
