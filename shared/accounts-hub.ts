// Accounts hub model: one place that describes every subscription account a
// user can connect with their own login (no API key), what it powers inside
// OpenChatCut, and its limits. Pure data + derivation, shared by the settings
// UI and the /api/accounts server surface so both report identical states.
//
// Credential invariant: OpenChatCut never reads, copies, or stores provider
// credentials. Each account is owned by the provider's official CLI/login
// flow; the hub only reads the same status summaries the existing vendor
// pages already read, and its "connect" action routes to those pages.
import type { ClaudeCodeAgentStatus } from './claude-code-agent';
import type { CodexAgentStatus } from './codex-agent';
import type { AntigravityAgentStatus } from './antigravity-agent';

export type AccountId = 'claude' | 'google' | 'chatgpt';

/** What a connected account can drive inside the editor. */
export type AccountPower = 'agent' | 'image' | 'voice' | 'text';

export type AccountState =
  | 'connected'        // signed in and usable now
  | 'needs-ack'        // signed in, but the ToS risk warning is not accepted yet
  | 'not-connected'    // CLI present, user has not signed in
  | 'not-installed'    // official CLI not found on this machine
  | 'unsupported'      // CLI present but too old / unsupported
  | 'loading'
  | 'error';

export interface AccountDefinition {
  readonly id: AccountId;
  /** Chinese original; the i18n key (see src/i18n). */
  readonly title: string;
  readonly vendor: 'anthropic' | 'antigravity' | 'openai';
  /** Settings vendor-page key the connect action opens (existing login flow). */
  readonly settingsRoute: string;
  readonly powers: readonly AccountPower[];
  /** Chinese originals; i18n keys. */
  readonly powersNote: string;
  readonly limitsNote: string;
  /** Terminal command the user runs themselves, when login is CLI-owned. */
  readonly loginCommand?: string;
  /** Keystore name of the risk acknowledgement gate, when one applies. */
  readonly riskAckKey?: 'CODEX_RISK_ACK' | 'ANTIGRAVITY_RISK_ACK';
}

export const ACCOUNT_DEFINITIONS: readonly AccountDefinition[] = [
  {
    id: 'claude',
    title: 'Claude 订阅',
    vendor: 'anthropic',
    settingsRoute: 'llm/claude-code',
    powers: ['agent'],
    powersNote: '驱动编辑 Agent：对话剪辑、调用时间线工具、理解画面。',
    limitsNote: '用量与限额由你的 Claude 套餐决定；凭据由官方 Claude Code CLI 管理，OpenChatCut 不读取。',
    loginCommand: 'claude auth login',
  },
  {
    id: 'google',
    title: 'Google AI Pro / Ultra',
    vendor: 'antigravity',
    settingsRoute: 'llm/antigravity',
    powers: ['agent', 'image', 'text'],
    powersNote: '驱动编辑 Agent（Gemini 模型）、用订阅生成图片、生成文案文本。',
    limitsNote: '用量与限额由你的 Google AI 套餐决定；凭据由官方 Antigravity CLI (agy) 管理，OpenChatCut 不读取。',
    loginCommand: 'agy',
    riskAckKey: 'ANTIGRAVITY_RISK_ACK',
  },
  {
    id: 'chatgpt',
    title: 'ChatGPT 订阅',
    vendor: 'openai',
    settingsRoute: 'llm/codex',
    powers: ['agent'],
    powersNote: '驱动编辑 Agent：对话剪辑、调用时间线工具、理解画面。',
    limitsNote: '用量与限额由你的 ChatGPT 套餐决定；凭据由官方 Codex CLI 管理，OpenChatCut 不读取。',
    riskAckKey: 'CODEX_RISK_ACK',
  },
];

export interface AccountStatusInput {
  readonly claude: ClaudeCodeAgentStatus | null;
  readonly google: AntigravityAgentStatus | null;
  readonly chatgpt: CodexAgentStatus | null;
  /** Risk acknowledgement values from settings ('1' = accepted). */
  readonly riskAcks: Readonly<Record<string, string | undefined>>;
  /** True while the first status read for that account is still in flight. */
  readonly loading?: Partial<Record<AccountId, boolean>>;
}

export interface AccountSummary {
  readonly id: AccountId;
  readonly state: AccountState;
  readonly email: string | null;
  readonly plan: string | null;
  readonly version: string | null;
  readonly error: string | null;
}

function acked(def: AccountDefinition, input: AccountStatusInput): boolean {
  return !def.riskAckKey || input.riskAcks[def.riskAckKey] === '1';
}

function deriveClaude(def: AccountDefinition, input: AccountStatusInput): AccountSummary {
  const s = input.claude;
  const base = { id: def.id, email: s?.account?.email ?? null, plan: s?.account?.subscriptionType ?? null, version: s?.version ?? null, error: s?.error ?? null };
  if (!s) return { ...base, state: input.loading?.claude ? 'loading' : 'error' };
  if (!s.installed) return { ...base, state: 'not-installed' };
  if (s.account?.loggedIn) return { ...base, state: acked(def, input) ? 'connected' : 'needs-ack' };
  return { ...base, state: s.error ? 'error' : 'not-connected' };
}

function deriveGoogle(def: AccountDefinition, input: AccountStatusInput): AccountSummary {
  const s = input.google;
  const base = { id: def.id, email: s?.account?.email ?? null, plan: s?.account?.planType ?? null, version: s?.version ?? null, error: s?.error ?? null };
  if (!s) return { ...base, state: input.loading?.google ? 'loading' : 'error' };
  if (!s.installed) return { ...base, state: 'not-installed' };
  if (!s.supported) return { ...base, state: 'unsupported' };
  if (s.authenticated) return { ...base, state: acked(def, input) ? 'connected' : 'needs-ack' };
  return { ...base, state: s.error ? 'error' : 'not-connected' };
}

function deriveChatgpt(def: AccountDefinition, input: AccountStatusInput): AccountSummary {
  const s = input.chatgpt;
  const base = { id: def.id, email: s?.account?.email ?? null, plan: s?.account?.planType ?? null, version: s?.version ?? null, error: s?.error ?? null };
  if (!s) return { ...base, state: input.loading?.chatgpt ? 'loading' : 'error' };
  if (!s.installed) return { ...base, state: 'not-installed' };
  // An API-key Codex session is not the subscription account this hub is for.
  if (s.account?.type === 'chatgpt') return { ...base, state: acked(def, input) ? 'connected' : 'needs-ack' };
  return { ...base, state: s.error ? 'error' : 'not-connected' };
}

const DERIVERS: Record<AccountId, (def: AccountDefinition, input: AccountStatusInput) => AccountSummary> = {
  claude: deriveClaude,
  google: deriveGoogle,
  chatgpt: deriveChatgpt,
};

export function deriveAccountSummaries(input: AccountStatusInput): readonly AccountSummary[] {
  return ACCOUNT_DEFINITIONS.map((def) => DERIVERS[def.id](def, input));
}

export function connectedAccountCount(summaries: readonly AccountSummary[]): number {
  return summaries.filter((s) => s.state === 'connected').length;
}
