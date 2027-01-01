import { isolateLtr } from '../../i18n/bidi';
import { useT } from '../../i18n/locale';
import { theme } from '../../theme';
import type { AntigravitySettingsController } from './useAntigravitySettings';
import { RiskWarningBox } from './RiskWarningBox';
import { displaySettingsError } from './settingsError';

type AccountState = 'loading' | 'missing' | 'unsupported' | 'signed-out' | 'signed-in' | 'error';

function accountState(controller: AntigravitySettingsController): AccountState {
  const { status } = controller;
  if (controller.loading && !status) return 'loading';
  if (!status) return 'error';
  if (!status.installed) return 'missing';
  if (!status.supported) return 'unsupported';
  if (status.authenticated) return 'signed-in';
  if (controller.error) return 'error';
  return 'signed-out';
}

const DOT: Record<AccountState, string> = {
  loading: theme.textDim,
  missing: theme.danger,
  unsupported: theme.danger,
  'signed-out': theme.textDim,
  'signed-in': theme.accent,
  error: theme.danger,
};

/**
 * Antigravity credentials live in the `agy` CLI, so this card reports install/auth
 * state and guides the user to the terminal command rather than offering an in-app
 * sign-in. It displays the mandatory risk warning and gates model discovery on acknowledgment.
 */
export function AntigravityAccountCard({
  controller,
  acknowledged = true,
  onToggleAcknowledge,
}: {
  readonly controller: AntigravitySettingsController;
  readonly acknowledged?: boolean;
  readonly onToggleAcknowledge?: (checked: boolean) => void | Promise<void>;
}) {
  const t = useT();
  const state = accountState(controller);
  const status = controller.status;
  const copy: Record<AccountState, readonly [string, string]> = {
    loading: [t('正在检查 Antigravity CLI…'), t('正在读取本机 agy 运行时状态。')],
    missing: [
      t('未检测到 Antigravity CLI (agy)'),
      t('请先安装 Google Antigravity CLI 并确认 agy 在 PATH 中。'),
    ],
    unsupported: [t('Antigravity CLI 版本过低'), t('请将 agy 更新到 1.0.0 或更高版本。')],
    'signed-out': [t('尚未登录 Antigravity'), t('在终端运行 agy login 完成登录后点击刷新。')],
    'signed-in': [t('已登录 Google Antigravity'), t('凭据与订阅均由本地 agy CLI 管理。')],
    error: [t('无法连接 Antigravity'), t('请确认开发服务正在运行后重试。')],
  };
  const [title, detail] = copy[state];
  const unackTitle = !acknowledged ? t('请先确认上方的风险提示') : undefined;

  return (
    <section style={card} aria-live="polite">
      <div style={summaryRow}>
        <span style={{ ...statusDot, background: DOT[state] }} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={summaryTitle}>{title}</div>
          <div style={summaryDetail}>{detail}</div>
          {state === 'signed-in' && status?.account && (
            <div style={metadata}>
              {status.account.email && <span>{t('账号')}: {isolateLtr(status.account.email)}</span>}
              {status.account.planType && <span>{t('套餐')}: {isolateLtr(status.account.planType)}</span>}
            </div>
          )}
        </div>
        {status?.version && <span dir="ltr" style={versionTag}>v{status.version}</span>}
      </div>

      <RiskWarningBox acknowledged={acknowledged} onToggleAcknowledge={onToggleAcknowledge ?? (() => {})} />

      <div style={actions}>
        <button
          type="button"
          style={button}
          disabled={controller.loading}
          onClick={() => { void controller.refresh(); }}
        >
          {controller.loading ? t('刷新中…') : t('刷新状态')}
        </button>
        {state === 'signed-in' && (
          <button
            type="button"
            style={button}
            disabled={controller.modelBusy || !acknowledged}
            title={unackTitle}
            onClick={() => { void controller.discoverModels(); }}
          >
            {controller.modelBusy ? t('读取中…') : t('读取模型')}
          </button>
        )}
      </div>
      {(controller.error ?? status?.error) && (
        <div role="alert" dir="auto" style={errorText}>{displaySettingsError((controller.error ?? status?.error)!, t)}</div>
      )}
      {controller.modelError && <div role="alert" dir="auto" style={errorText}>{controller.modelError}</div>}
    </section>
  );
}

const card: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 10, padding: '11px 13px',
  background: theme.bg, border: `0.5px solid ${theme.border}`, borderRadius: 4,
};
const summaryRow: React.CSSProperties = { display: 'flex', alignItems: 'flex-start', gap: 9 };
const statusDot: React.CSSProperties = {
  width: 8, height: 8, marginTop: 4, borderRadius: '50%', flex: '0 0 auto',
};
const summaryTitle: React.CSSProperties = {
  color: theme.text, fontSize: 12, fontWeight: 600, lineHeight: 1.35,
};
const summaryDetail: React.CSSProperties = {
  marginTop: 2, color: theme.textDim, fontSize: 10.5, lineHeight: 1.45,
};
const versionTag: React.CSSProperties = {
  flex: '0 0 auto', padding: '1px 5px', border: `0.5px solid ${theme.border}`,
  borderRadius: 4, color: theme.textDim, fontSize: 9.5,
};
const metadata: React.CSSProperties = {
  display: 'flex', flexWrap: 'wrap', gap: '2px 9px', marginTop: 5, color: theme.textMuted,
  fontSize: 10.5, lineHeight: 1.35, overflowWrap: 'anywhere',
};
const actions: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 };
const button: React.CSSProperties = {
  minHeight: 28, padding: '4px 9px', border: `0.5px solid ${theme.border}`, borderRadius: 4,
  background: 'transparent', color: theme.text, font: 'inherit', fontSize: 10.5, fontWeight: 500,
  cursor: 'pointer',
};
const errorText: React.CSSProperties = {
  paddingTop: 7, borderTop: `0.5px solid ${theme.border}`, color: theme.danger,
  fontSize: 10.5, lineHeight: 1.45,
};
