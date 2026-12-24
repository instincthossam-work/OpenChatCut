import type { ReactNode } from 'react';
import { theme } from '../../theme';
import { useT } from '../../i18n/locale';
import { VendorIcon } from './vendorIcons';
import { CodexAccountCard } from './CodexAccountCard';
import { ModelCapabilityEditor } from './ModelCapabilityEditor';
import { SettingsNoteAction } from './SettingsNoteAction.tsx';
import { modelValue, vendorConfigured, type SettingsVendorPage } from './settingsSchema';
import { fieldCardBox, ON, pageNote, pane } from './settingsVendorPane.styles';
import type { FieldCtx } from './settingsVendorPane';

/** Codex backend page: CLI/account status, risk acknowledgement, the model
 * picker and the capability override editor. Split out of settingsVendorPane.tsx
 * (which owns the generic field renderer) to keep both files inside the 500-line gate. */
export function CodexVendorPane({ page, hint, ctx, children, rawOverrides, onOverridesChange }: {
  page: SettingsVendorPage; hint: string; ctx: FieldCtx; children: ReactNode;
  rawOverrides: string; onOverridesChange: (value: string) => void;
}) {
  const t = useT();
  const status = ctx.codex.status;
  const acknowledged = Boolean(ctx.status?.models?.CODEX_RISK_ACK === '1');
  const statusLabel = !status ? t('状态未知')
    : !status.installed ? t('CLI 未安装')
      : status.loginPending || ctx.codex.login ? t('登录中')
        : status.account?.type === 'chatgpt' ? (acknowledged ? t('已登录') : t('需确认提示'))
          : status.account ? t('API Key 模式')
            : status.error || ctx.codex.error ? t('连接异常') : t('未登录');
  const on = vendorConfigured(ctx.status, page, status);
  const capabilityModelId = (ctx.values.CODEX_MODEL ?? modelValue(ctx.status, 'CODEX_MODEL'))
    || ctx.codex.models.find((model) => model.isDefault)?.id
    || '';

  const toggleAcknowledge = async (checked: boolean) => {
    await fetch('/api/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ CODEX_RISK_ACK: checked ? '1' : '0' }),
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
      <CodexAccountCard
        controller={ctx.codex}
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
          <ModelCapabilityEditor backend="codex" provider="openai"
            modelId={capabilityModelId}
            rawOverrides={rawOverrides}
            onChange={onOverridesChange} />
        )}
      </section>
    </div>
  );
}
