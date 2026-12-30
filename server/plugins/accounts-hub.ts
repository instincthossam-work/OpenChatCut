// GET /api/accounts — one aggregated, credential-free view of the user's
// subscription accounts (Claude / Google AI / ChatGPT) for the Accounts hub.
// It only re-reads the same status summaries the per-vendor pages already
// expose; login/logout stay with each provider's official CLI flow.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import {
  ACCOUNT_DEFINITIONS, SERVICE_DEFINITIONS, accountTitle, connectedAccountCount,
  deriveAccountSummaries, deriveServiceSummaries,
  type AccountSummary, type ServiceSummary,
} from '../../shared/accounts-hub.ts';
import { uiLocale } from '../ui-locale.ts';
import { readCopilotAuth } from '../copilot/client.ts';
import { getKey } from '../keystore.ts';
import { claudeCodeStatus } from './claude-code-agent.ts';
import { codexStatus } from './codex-agent.ts';
import { antigravityStatus } from './antigravity-agent.ts';

export interface AccountsHubResponse {
  readonly accounts: readonly (AccountSummary & {
    readonly title: string;
    readonly settingsRoute: string;
    readonly powers: readonly string[];
  })[];
  readonly connected: number;
  readonly total: number;
  readonly services: readonly (ServiceSummary & {
    readonly title: string;
    readonly cost: string;
    readonly settingsRoute: string | null;
    readonly powers: readonly string[];
  })[];
}

const settle = async <T>(read: () => Promise<T>): Promise<T | null> => {
  try { return await read(); } catch { return null; }
};

export async function accountsHubStatus(): Promise<AccountsHubResponse> {
  const [claude, google, chatgpt] = await Promise.all([
    settle(claudeCodeStatus),
    settle(() => antigravityStatus({ refresh: false })),
    settle(codexStatus),
  ]);
  const summaries = deriveAccountSummaries({
    claude, google, chatgpt,
    riskAcks: {
      ANTIGRAVITY_RISK_ACK: getKey('ANTIGRAVITY_RISK_ACK'),
      CODEX_RISK_ACK: getKey('CODEX_RISK_ACK'),
    },
  });
  const configured: Record<string, boolean> = {};
  for (const def of SERVICE_DEFINITIONS) {
    for (const name of def.detectKeys ?? []) configured[name] = Boolean(getKey(name as Parameters<typeof getKey>[0]));
  }
  const copilot = await settle(readCopilotAuth);
  const serviceSummaries = deriveServiceSummaries(configured, Boolean(copilot?.authenticated));
  return {
    services: serviceSummaries.map((summary) => {
      const def = SERVICE_DEFINITIONS.find((d) => d.id === summary.id)!;
      return { ...summary, title: def.title, cost: def.cost, settingsRoute: def.settingsRoute, powers: def.powers };
    }),
    accounts: summaries.map((summary) => {
      const def = ACCOUNT_DEFINITIONS.find((d) => d.id === summary.id)!;
      return { ...summary, title: accountTitle(def, uiLocale()), settingsRoute: def.settingsRoute, powers: def.powers };
    }),
    connected: connectedAccountCount(summaries),
    total: summaries.length,
  };
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  const path = pathname.startsWith('/api/accounts') ? pathname.slice('/api/accounts'.length) || '/' : pathname;
  if (path !== '/') return sendJson(res, 404, { error: 'not found' });
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
  return sendJson(res, 200, await accountsHubStatus());
}

export function accountsHubPlugin(): Plugin {
  return {
    name: 'openchatcut-accounts-hub',
    configureServer(server) {
      server.middlewares.use('/api/accounts', (req, res) => {
        void handle(req, res).catch(() => sendJson(res, 500, { error: 'Accounts request failed.' }));
      });
    },
  };
}
