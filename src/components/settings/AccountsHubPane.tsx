// Accounts hub: connect your own subscriptions (Claude / Google AI /
// ChatGPT) in one place, without API keys. Status comes from the same
// controllers the vendor pages use; "connect" routes to the existing login
// flow for that account — the hub never handles credentials itself.
import { useT } from '../../i18n/locale';
import { tCount } from '../../i18n/count';
import { isolateLtr } from '../../i18n/bidi';
import { theme } from '../../theme';
import {
  ACCOUNT_DEFINITIONS, SERVICE_DEFINITIONS, connectedAccountCount, deriveAccountSummaries,
  deriveServiceSummaries,
  type AccountDefinition, type AccountState, type AccountSummary,
  type CostBadge, type ServiceDefinition, type ServiceGroup, type ServicePower, type ServiceState,
} from '../../../shared/accounts-hub';
import { VendorIcon } from './vendorIcons';
import type { FieldCtx } from './settingsVendorPane';
import { ON, WARN, pane } from './settingsVendorPane.styles';
import { displaySettingsError } from './settingsError';

const STATE_LABEL: Record<AccountState, string> = {
  connected: '已连接',
  'needs-ack': '已登录 · 待确认风险提示',
  'not-connected': '未连接',
  'not-installed': '未检测到官方 CLI',
  unsupported: 'CLI 版本不受支持',
  loading: '检测中…',
  error: '暂时不可用',
};

const POWER_LABEL: Record<ServicePower, string> = {
  agent: '编辑 Agent',
  image: '生成图片',
  voice: '配音',
  text: '生成文案',
  video: '生成视频',
  music: '生成音乐',
  publish: '发布',
  storage: '存储',
  dev: '开发',
  research: '联网研究',
};

const GROUP_LABEL: Record<ServiceGroup, string> = {
  ai: 'AI 订阅与模型',
  media: '媒体生成',
  publishing: '发布平台',
  storage: '存储',
  dev: '开发',
};

const COST_LABEL: Record<CostBadge, string> = {
  subscription: '订阅',
  free: '免费',
  paid: '付费',
  'paid-off': '付费 · 已关闭',
  manual: '手动 / 未接入',
};

const SERVICE_STATE_LABEL: Record<ServiceState, string> = {
  connected: '已连接',
  'not-connected': '未连接',
  manual: '未接入',
  disabled: '已关闭',
};

export function AccountsHubPane({ ctx }: { ctx: FieldCtx }) {
  const t = useT();
  const summaries = deriveAccountSummaries({
    claude: ctx.claudeCode.status,
    google: ctx.antigravity.status,
    chatgpt: ctx.codex.status,
    riskAcks: {
      ANTIGRAVITY_RISK_ACK: ctx.status?.models?.ANTIGRAVITY_RISK_ACK,
      CODEX_RISK_ACK: ctx.status?.models?.CODEX_RISK_ACK,
    },
    loading: {
      claude: ctx.claudeCode.loading,
      google: ctx.antigravity.loading,
      chatgpt: ctx.codex.loading,
    },
  });
  const connected = connectedAccountCount(summaries);
  const refreshAll = (): void => {
    void ctx.claudeCode.refresh();
    void ctx.antigravity.refresh();
    void ctx.codex.refresh();
    void ctx.refreshStatus();
  };
  return (
    <div style={pane}>
      <div>
        <b style={{ fontSize: 13 }}>{t('我的账号')}</b>
        <span style={{ fontSize: 11, color: connected > 0 ? ON : theme.textDim, marginInlineStart: 8 }}>
          {tCount('已连接 {n}/{total}', connected, { total: summaries.length })}
        </span>
        <div style={{ fontSize: 11.5, color: theme.textDim, marginTop: 3 }}>
          {t('用你自己的订阅登录，无需 API Key。登录由各厂商官方流程完成，OpenChatCut 不读取或保存你的凭据。')}
        </div>
      </div>
      {ACCOUNT_DEFINITIONS.map((def) => (
        <AccountCard key={def.id} def={def}
          summary={summaries.find((s) => s.id === def.id)!}
          onConnect={() => ctx.openPage(def.settingsRoute)} />
      ))}
      <ServiceSections ctx={ctx} />
      <div>
        <button type="button" onClick={refreshAll} style={ghostBtn}>{t('重新检测全部')}</button>
      </div>
    </div>
  );
}

function AccountCard({ def, summary, onConnect }: {
  def: AccountDefinition; summary: AccountSummary; onConnect: () => void;
}) {
  const t = useT();
  const tone = summary.state === 'connected' ? ON
    : summary.state === 'needs-ack' ? theme.gold
    : summary.state === 'error' || summary.state === 'not-installed' || summary.state === 'unsupported' ? WARN
    : theme.textDim;
  return (
    <section style={card} aria-live="polite">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <VendorIcon vendor={def.vendor} size={18} />
        <b style={{ fontSize: 12.5, flex: 1 }}>{t(def.title)}</b>
        <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: tone }} />
        <span style={{ fontSize: 11, color: tone }}>{t(STATE_LABEL[summary.state])}</span>
      </div>
      {(summary.email || summary.plan) && (
        <div style={meta}>
          {summary.email && <span dir="ltr">{summary.email}</span>}
          {summary.plan && <span>{t('套餐：{plan}', { plan: isolateLtr(summary.plan) })}</span>}
          {summary.version && <span dir="ltr">CLI {summary.version}</span>}
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {def.powers.map((power) => (
          <span key={power} style={chip}>{t(POWER_LABEL[power])}</span>
        ))}
      </div>
      <div style={note}>{t(def.powersNote)}</div>
      <div style={note}>{t(def.limitsNote)}</div>
      {summary.state !== 'connected' && def.loginCommand && (
        <div style={note}>{t('在终端运行')} <code dir="ltr" style={code}>{def.loginCommand}</code> {t('完成登录')}</div>
      )}
      {summary.error && summary.state === 'error' && <div role="alert" dir="auto" style={{ ...note, color: WARN }}>{displaySettingsError(summary.error, t)}</div>}
      <div>
        <button type="button" onClick={onConnect} style={summary.state === 'connected' ? ghostBtn : primaryBtn}>
          {summary.state === 'connected' ? t('管理') : summary.state === 'needs-ack' ? t('去确认') : t('连接账号')}
        </button>
      </div>
    </section>
  );
}

function ServiceSections({ ctx }: { ctx: FieldCtx }) {
  const t = useT();
  const configured: Record<string, boolean> = {};
  for (const [name, state] of Object.entries(ctx.status?.keys ?? {})) configured[name] = Boolean(state?.configured);
  if (ctx.status?.models?.EDGE_TTS_RISK_ACK === '1') configured.EDGE_TTS_RISK_ACK = true;
  const summaries = deriveServiceSummaries(configured, Boolean(ctx.copilot.status?.authenticated));
  const groups: ServiceGroup[] = ['ai', 'media', 'publishing', 'storage', 'dev'];
  return (
    <>
      {groups.map((group) => (
        <div key={group} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <b style={{ fontSize: 12.5 }}>{t(GROUP_LABEL[group])}</b>
          {SERVICE_DEFINITIONS.filter((d) => d.group === group).map((def) => (
            <ServiceCard key={def.id} def={def}
              state={summaries.find((x) => x.id === def.id)!.state}
              onConnect={def.settingsRoute ? () => ctx.openPage(def.settingsRoute!) : undefined} />
          ))}
        </div>
      ))}
    </>
  );
}

function ServiceCard({ def, state, onConnect }: {
  def: ServiceDefinition; state: ServiceState; onConnect?: () => void;
}) {
  const t = useT();
  const tone = state === 'connected' ? ON : theme.textDim;
  return (
    <section style={card} aria-live="polite">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <VendorIcon vendor={def.vendor as never} size={18} />
        <b style={{ fontSize: 12.5, flex: 1 }}>{def.title}</b>
        <span style={chip}>{t(COST_LABEL[def.cost])}</span>
        <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: tone }} />
        <span style={{ fontSize: 11, color: tone }}>{t(SERVICE_STATE_LABEL[state])}</span>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {def.powers.map((power) => (
          <span key={power} style={chip}>{t(POWER_LABEL[power])}</span>
        ))}
      </div>
      <div style={note}>{t(def.note)}</div>
      {onConnect && (
        <div>
          <button type="button" onClick={onConnect} style={state === 'connected' ? ghostBtn : primaryBtn}>
            {state === 'connected' ? t('管理') : t('连接账号')}
          </button>
        </div>
      )}
    </section>
  );
}

const card: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px',
  background: theme.bg, border: `0.5px solid ${theme.border}`, borderRadius: 6,
};
const meta: React.CSSProperties = {
  display: 'flex', flexWrap: 'wrap', gap: '2px 10px', color: theme.textMuted, fontSize: 11,
};
const chip: React.CSSProperties = {
  padding: '2px 8px', border: `0.5px solid ${theme.border}`, borderRadius: 999,
  color: theme.textMuted, fontSize: 10.5,
};
const note: React.CSSProperties = { color: theme.textDim, fontSize: 11, lineHeight: 1.5 };
const code: React.CSSProperties = {
  fontFamily: 'Geist Mono, ui-monospace, monospace', color: theme.textStrong, userSelect: 'all',
};
const primaryBtn: React.CSSProperties = {
  minHeight: 30, padding: '5px 14px', border: 'none', borderRadius: 5,
  background: theme.accent, color: theme.onAccent, font: 'inherit', fontSize: 11.5,
  fontWeight: 600, cursor: 'pointer',
};
const ghostBtn: React.CSSProperties = {
  minHeight: 30, padding: '5px 14px', border: `0.5px solid ${theme.border}`, borderRadius: 5,
  background: 'transparent', color: theme.text, font: 'inherit', fontSize: 11.5, cursor: 'pointer',
};
