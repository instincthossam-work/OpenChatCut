import type { ReactNode } from 'react';
import { theme } from '../../theme';
import { useT } from '../../i18n/locale';
import { antigravityProviderForModel } from '../../../shared/model-capabilities';
import { VendorIcon } from './vendorIcons';
import { AntigravityAccountCard } from './AntigravityAccountCard';
import { ModelCapabilityEditor } from './ModelCapabilityEditor';
import { SettingsNoteAction } from './SettingsNoteAction.tsx';
import { modelValue, vendorConfigured, type SettingsVendorPage } from './settingsSchema';
import { fieldCardBox, ON, pageNote, pane } from './settingsVendorPane.styles';
import type { FieldCtx } from './settingsVendorPane';

export function AntigravityVendorPane({ page, hint, ctx, children, rawOverrides, onOverridesChange }: {
  readonly page: SettingsVendorPage;
  readonly hint: string;
  readonly ctx: FieldCtx;
  readonly children: ReactNode;
  readonly rawOverrides: string;
  readonly onOverridesChange: (value: string) => void;
}) {
  const t = useT();
  const status = ctx.antigravity.status;
  const acknowledged = Boolean(ctx.status?.models?.ANTIGRAVITY_RISK_ACK === '1');
  const statusLabel = !status ? t('状态未知')
    : !status.installed ? t('CLI 未安装')
      : !status.supported ? t('版本过低')
        : status.authenticated ? (acknowledged ? t('已就绪') : t('需确认提示'))
          : status.error || ctx.antigravity.error ? t('连接异常') : t('未登录');
  const on = vendorConfigured(ctx.status, page, ctx.codex.status, ctx.copilot.status, ctx.claudeCode.status, status);
  const capabilityModelId = (ctx.values.ANTIGRAVITY_MODEL ?? modelValue(ctx.status, 'ANTIGRAVITY_MODEL'))
    || ctx.antigravity.models.find((model) => model.isDefault)?.id
    || '';
  const capabilityProvider = capabilityModelId
    ? antigravityProviderForModel(capabilityModelId)
    : 'gemini';

  const toggleAcknowledge = async (checked: boolean) => {
    await fetch('/api/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ANTIGRAVITY_RISK_ACK: checked ? '1' : '0' }),
    });
    await ctx.refreshStatus();
  };

  return (
    <div style={pane}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <VendorIcon vendor={page.vendor} size={18} />
          <b style={{ fontSize: 13 }}>{t(page.title)}</b>
          <span style={{ fontSize: 11, color: on ? ON : theme.textDim }}>{statusLabel}</span>
        </div>
        <div style={{ fontSize: 11.5, color: theme.textDim, marginTop: 3, paddingInlineStart: 26 }}>{t(hint)}</div>
      </div>
      <AntigravityAccountCard
        controller={ctx.antigravity}
        acknowledged={acknowledged}
        onToggleAcknowledge={toggleAcknowledge}
      />
      <section style={fieldCardBox}>
        {page.note && <div style={pageNote}>{t(page.note)}</div>}
        {page.noteAction && <SettingsNoteAction config={page.noteAction} onOpenPage={ctx.openPage} />}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: page.note ? 9 : 0 }}>
          {children}
        </div>
        {capabilityModelId && (
          <ModelCapabilityEditor backend="antigravity" provider={capabilityProvider}
            modelId={capabilityModelId}
            rawOverrides={rawOverrides}
            onChange={onOverridesChange} />
        )}
      </section>
    </div>
  );
}
