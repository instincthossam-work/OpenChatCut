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

/**
 * Account title in the interface language, for surfaces that cannot run the
 * UI dictionary (the /api/accounts response). The definition title stays the
 * Chinese i18n key; Arabic/English match src/i18n/dict/{ar,en}, other
 * locales fall back to English like the dictionary does.
 */
const ACCOUNT_TITLES: Readonly<Record<AccountId, { readonly en: string; readonly ar: string }>> = {
  claude: { en: 'Claude subscription', ar: 'اشتراك Claude' },
  google: { en: 'Google AI Pro / Ultra', ar: 'Google AI Pro / Ultra' },
  chatgpt: { en: 'ChatGPT subscription', ar: 'اشتراك ChatGPT' },
};

export function accountTitle(def: AccountDefinition, locale: string): string {
  if (locale === 'zh') return def.title;
  const titles = ACCOUNT_TITLES[def.id];
  return locale === 'ar' ? titles.ar : titles.en;
}

// ── Expanded service catalog ────────────────────────────────────────────────
// Beyond the three subscription CLIs above, the hub lists every service a
// user may connect, grouped. Detection is honest: a card is "connected" only
// when its existing keystore entries are configured (boolean presence, never
// values) or its official CLI reports authenticated. Services with no
// integration yet are explicit manual placeholders — never faked as connected.
export type ServiceGroup = 'ai' | 'media' | 'publishing' | 'storage' | 'dev';
export type CostBadge = 'subscription' | 'free' | 'paid' | 'paid-off' | 'manual';
export type ServicePower = AccountPower | 'video' | 'music' | 'publish' | 'storage' | 'dev' | 'research';
export type ServiceState = 'connected' | 'not-connected' | 'manual' | 'disabled';

export interface ServiceDefinition {
  readonly id: string;
  readonly title: string;
  readonly group: ServiceGroup;
  readonly vendor: string;
  readonly cost: CostBadge;
  readonly powers: readonly ServicePower[];
  /** Existing settings page key, or null for manual placeholders. */
  readonly settingsRoute: string | null;
  /** Keystore names whose configured-presence means connected. */
  readonly detectKeys?: readonly string[];
  /** Chinese original; i18n key. */
  readonly note: string;
}

const SUB_NOTE = '订阅登录或在对应页面配置；凭据不由 OpenChatCut 读取。';
const KEY_NOTE = '在对应页面配置你自己的 Key 后自动显示已连接；费用由该服务账单决定。';
const MANUAL_NOTE = '尚未接入：此卡片仅作占位，不会假装已连接。';
const PUBLISH_NOTE = '通过 Upload-Post 发布：先在那里连接账号并配置 Profile。';

export const SERVICE_DEFINITIONS: readonly ServiceDefinition[] = [
  // AI subscriptions / models
  { id: 'muse', title: 'Muse', group: 'ai', vendor: 'llm', cost: 'manual', powers: ['agent', 'text'], settingsRoute: null, note: 'Muse 暂无官方 CLI 接入 OpenChatCut：此卡片仅作占位，不会假装已连接。' },
  { id: 'grok', title: 'Grok / xAI', group: 'ai', vendor: 'xai', cost: 'subscription', powers: ['agent', 'image', 'video'], settingsRoute: 'llm/xai-oauth', detectKeys: ['LLM_XAI_OAUTH_API_KEY'], note: SUB_NOTE },
  { id: 'copilot', title: 'GitHub Copilot', group: 'ai', vendor: 'copilot', cost: 'subscription', powers: ['agent'], settingsRoute: 'llm/copilot', note: SUB_NOTE },
  { id: 'perplexity', title: 'Perplexity', group: 'ai', vendor: 'llm', cost: 'manual', powers: ['research'], settingsRoute: null, note: MANUAL_NOTE },
  { id: 'deepseek', title: 'DeepSeek', group: 'ai', vendor: 'deepseek', cost: 'paid', powers: ['agent', 'text'], settingsRoute: 'llm/deepseek', detectKeys: ['LLM_DEEPSEEK_API_KEY'], note: KEY_NOTE },
  { id: 'qwen', title: 'Qwen', group: 'ai', vendor: 'qwen', cost: 'paid', powers: ['agent', 'text'], settingsRoute: 'llm/qwen', detectKeys: ['LLM_QWEN_API_KEY'], note: KEY_NOTE },
  { id: 'kimi', title: 'Kimi', group: 'ai', vendor: 'kimi', cost: 'paid', powers: ['agent', 'text'], settingsRoute: 'llm/kimi', detectKeys: ['LLM_KIMI_API_KEY'], note: KEY_NOTE },
  { id: 'mistral', title: 'Mistral', group: 'ai', vendor: 'mistral', cost: 'paid', powers: ['agent', 'text', 'voice'], settingsRoute: 'llm/mistral', detectKeys: ['LLM_MISTRAL_API_KEY'], note: KEY_NOTE },
  { id: 'glm', title: 'GLM / Zhipu', group: 'ai', vendor: 'glm', cost: 'paid', powers: ['agent', 'text'], settingsRoute: 'llm/glm', detectKeys: ['LLM_GLM_API_KEY'], note: KEY_NOTE },
  { id: 'openrouter', title: 'OpenRouter', group: 'ai', vendor: 'openrouter', cost: 'paid', powers: ['agent', 'text'], settingsRoute: 'llm/openrouter', detectKeys: ['LLM_OPENROUTER_API_KEY'], note: KEY_NOTE },
  { id: 'ollama', title: 'Ollama (Local)', group: 'ai', vendor: 'ollama', cost: 'free', powers: ['agent', 'text'], settingsRoute: 'llm/ollama', note: '本地运行，免费；状态以对应页面测试连接为准。' },
  // Media generation
  { id: 'fal', title: 'Fal.ai', group: 'media', vendor: 'fal', cost: 'paid', powers: ['image', 'video'], settingsRoute: 'image/fal', detectKeys: ['FAL_KEY'], note: KEY_NOTE },
  { id: 'ofox', title: 'OFox', group: 'media', vendor: 'ofox', cost: 'paid', powers: ['video', 'agent'], settingsRoute: 'video/ofox', detectKeys: ['LLM_OFOX_API_KEY'], note: KEY_NOTE },
  { id: 'minimax', title: 'MiniMax / Hailuo', group: 'media', vendor: 'minimax', cost: 'paid', powers: ['image', 'video', 'voice', 'music'], settingsRoute: 'image/minimax', detectKeys: ['MINIMAX_API_KEY'], note: KEY_NOTE },
  { id: 'seedance', title: 'Seedance', group: 'media', vendor: 'seedance', cost: 'paid', powers: ['video'], settingsRoute: 'video/seedance', detectKeys: ['SEEDANCE_API_KEY'], note: KEY_NOTE },
  { id: 'kling', title: 'Kling', group: 'media', vendor: 'kling', cost: 'paid', powers: ['video'], settingsRoute: 'video/kling', detectKeys: ['KLING_API_KEY'], note: KEY_NOTE },
  { id: 'elevenlabs', title: 'ElevenLabs', group: 'media', vendor: 'elevenlabs', cost: 'paid', powers: ['voice'], settingsRoute: 'voice/elevenlabs', detectKeys: ['ELEVENLABS_API_KEY'], note: KEY_NOTE },
  { id: 'edge-tts', title: 'Edge TTS', group: 'media', vendor: 'edgetts', cost: 'free', powers: ['voice'], settingsRoute: 'voice/edge', detectKeys: ['EDGE_TTS_RISK_ACK'], note: '免费非官方接口；确认风险提示后启用。' },
  { id: 'mureka', title: 'Mureka', group: 'media', vendor: 'mureka', cost: 'paid', powers: ['music'], settingsRoute: 'music/mureka', detectKeys: ['MUREKA_API_KEY'], note: KEY_NOTE },
  { id: 'sonilo', title: 'Sonilo', group: 'media', vendor: 'sonilo', cost: 'paid', powers: ['music'], settingsRoute: 'music/sonilo', detectKeys: ['SONILO_API_KEY'], note: KEY_NOTE },
  { id: 'higgsfield', title: 'Higgsfield', group: 'media', vendor: 'llm', cost: 'paid-off', powers: ['image', 'video'], settingsRoute: null, note: '付费 API 默认关闭，未接入；不会产生任何费用。' },
  { id: 'suno', title: 'Suno', group: 'media', vendor: 'llm', cost: 'manual', powers: ['music'], settingsRoute: null, note: MANUAL_NOTE },
  { id: 'udio', title: 'Udio', group: 'media', vendor: 'llm', cost: 'manual', powers: ['music'], settingsRoute: null, note: MANUAL_NOTE },
  // Publishing (all via existing Upload-Post integration)
  { id: 'youtube', title: 'YouTube', group: 'publishing', vendor: 'uploadpost', cost: 'free', powers: ['publish'], settingsRoute: 'publish/upload-post', detectKeys: ['UPLOAD_POST_API_KEY'], note: PUBLISH_NOTE },
  { id: 'tiktok', title: 'TikTok', group: 'publishing', vendor: 'uploadpost', cost: 'free', powers: ['publish'], settingsRoute: 'publish/upload-post', detectKeys: ['UPLOAD_POST_API_KEY'], note: PUBLISH_NOTE },
  { id: 'instagram', title: 'Instagram', group: 'publishing', vendor: 'uploadpost', cost: 'free', powers: ['publish'], settingsRoute: 'publish/upload-post', detectKeys: ['UPLOAD_POST_API_KEY'], note: PUBLISH_NOTE },
  { id: 'facebook', title: 'Facebook', group: 'publishing', vendor: 'uploadpost', cost: 'free', powers: ['publish'], settingsRoute: 'publish/upload-post', detectKeys: ['UPLOAD_POST_API_KEY'], note: PUBLISH_NOTE },
  { id: 'x', title: 'X', group: 'publishing', vendor: 'uploadpost', cost: 'free', powers: ['publish'], settingsRoute: 'publish/upload-post', detectKeys: ['UPLOAD_POST_API_KEY'], note: PUBLISH_NOTE },
  // Storage
  { id: 'local-disk', title: 'Local Disk', group: 'storage', vendor: 'localdisk', cost: 'free', powers: ['storage'], settingsRoute: 'storage/projects', note: '工程默认保存在本机。' },
  { id: 'r2', title: 'Cloudflare R2 / S3', group: 'storage', vendor: 'r2', cost: 'paid', powers: ['storage'], settingsRoute: 'storage/r2', detectKeys: ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'], note: KEY_NOTE },
  { id: 'google-drive', title: 'Google Drive', group: 'storage', vendor: 'gemini', cost: 'manual', powers: ['storage'], settingsRoute: null, note: MANUAL_NOTE },
  // Dev
  { id: 'github', title: 'GitHub', group: 'dev', vendor: 'copilot', cost: 'subscription', powers: ['dev', 'agent'], settingsRoute: 'llm/copilot', note: SUB_NOTE },
];

export interface ServiceSummary {
  readonly id: string;
  readonly group: ServiceGroup;
  readonly state: ServiceState;
}

/** configured: boolean presence per keystore name (never values). */
export function deriveServiceSummaries(
  configured: Readonly<Record<string, boolean>>,
  copilotAuthenticated?: boolean,
): readonly ServiceSummary[] {
  return SERVICE_DEFINITIONS.map((def) => {
    let state: ServiceState;
    if (def.cost === 'paid-off') state = 'disabled';
    else if (!def.settingsRoute) state = 'manual';
    else if (def.id === 'copilot' || def.id === 'github') state = copilotAuthenticated ? 'connected' : 'not-connected';
    else if (def.detectKeys?.length) state = def.detectKeys.every((k) => configured[k]) ? 'connected' : 'not-connected';
    else state = 'not-connected';
    return { id: def.id, group: def.group, state };
  });
}
