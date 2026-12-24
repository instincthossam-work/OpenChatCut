import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import type {
  AntigravityAgentModelsResponse,
  AntigravityAgentStatus,
  AntigravityTurnRequest,
  AntigravityTurnStreamEvent,
} from '../../shared/antigravity-agent.ts';
import { assertRunBackendRiskAcknowledged } from '../agent-runs/subscription-run-policy.ts';
import { externalMcpToken } from '../editor-auth.ts';
import { listAntigravityModels, readAntigravityAuth } from '../antigravity/client.ts';
import {
  inspectAntigravityInstallation,
  MINIMUM_ANTIGRAVITY_VERSION,
  type AntigravityInstallation,
} from '../antigravity/installation.ts';
import { removeStaleAntigravityMcp } from '../antigravity/mcp-lease.ts';
import { handleAntigravityTextRequest } from '../antigravity/text-route.ts';
import { runAntigravityTurn } from '../antigravity/turn-runner.ts';
import { getKey } from '../keystore.ts';

class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded || res.destroyed) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function shortString(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== 'string' || !value || value.length > maxLength) {
    throw new HttpError(400, `${field} is invalid`);
  }
  return value;
}

function unsupportedMessage(): string {
  return `Google Antigravity CLI ${MINIMUM_ANTIGRAVITY_VERSION} or newer is required. Update agy and try again.`;
}

function unavailableMessage(installation: AntigravityInstallation): string {
  if (!installation.installed) return 'Antigravity CLI (agy) is not installed.';
  if (!installation.supported) return unsupportedMessage();
  return 'Antigravity CLI is unavailable.';
}

/** `agy models` behind both routes is cached and rate-limited in server/antigravity/models-probe.ts. */
interface ProbeRequest { readonly refresh: boolean }

export async function antigravityStatus({ refresh }: ProbeRequest): Promise<AntigravityAgentStatus> {
  const installation = await inspectAntigravityInstallation();
  if (!installation.installed) {
    return { installed: false, version: null, path: null, supported: false, authenticated: false, account: null };
  }
  if (!installation.supported || !installation.path) {
    return {
      installed: true,
      version: installation.version,
      path: installation.path,
      supported: false,
      authenticated: false,
      account: null,
      error: unsupportedMessage(),
    };
  }
  const account = await readAntigravityAuth(installation.path, { refresh });
  return {
    installed: true,
    version: installation.version,
    path: installation.path,
    supported: true,
    authenticated: account.loggedIn,
    account: account.loggedIn ? account : null,
    ...(account.loggedIn ? {} : { error: 'Not authenticated. Run `agy` in a terminal to authenticate.' }),
  };
}

async function antigravityModels({ refresh }: ProbeRequest): Promise<AntigravityAgentModelsResponse> {
  const installation = await inspectAntigravityInstallation();
  if (!installation.path || !installation.supported) {
    return { models: [], error: unavailableMessage(installation) };
  }
  try {
    const models = await listAntigravityModels(installation.path, { refresh });
    return { models };
  } catch (error) {
    return {
      models: [],
      error: error instanceof Error ? error.message : 'Unable to discover Antigravity models. Try again.',
    };
  }
}

function reasoningEffort(value: unknown): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null;
}

export function parseAntigravityTurnRequest(body: Record<string, unknown>): AntigravityTurnRequest {
  const requestedModel = body.model === undefined ? '' : shortString(body.model, 'model', 256).trim();
  const savedModel = getKey('ANTIGRAVITY_MODEL').trim().slice(0, 256);
  const hasRequestedEffort = body.reasoningEffort !== undefined;
  const requestedEffort = body.reasoningEffort === null || body.reasoningEffort === undefined
    ? ''
    : reasoningEffort(body.reasoningEffort);
  if (hasRequestedEffort && body.reasoningEffort !== null && !requestedEffort) {
    throw new HttpError(400, 'reasoningEffort is invalid');
  }
  const savedEffort = getKey('ANTIGRAVITY_REASONING_EFFORT').trim().slice(0, 64);
  const model = requestedModel || savedModel || undefined;
  const effort = hasRequestedEffort
    ? (requestedEffort || undefined)
    : (savedEffort || undefined);

  return {
    requestId: shortString(body.requestId, 'requestId', 128),
    system: typeof body.system === 'string' ? body.system.slice(0, 1024 * 1024) : '',
    prompt: shortString(body.prompt, 'prompt', 2 * 1024 * 1024),
    projectId: shortString(body.projectId, 'projectId', 256),
    ...(model ? { model } : {}),
    ...(effort ? { reasoningEffort: effort } : {}),
    ...(typeof body.conversationId === 'string' && body.conversationId
      ? { conversationId: body.conversationId } : {}),
    ...(body.approvalMode === 'auto' || body.approvalMode === 'manual'
      ? { approvalMode: body.approvalMode } : {}),
  };
}

let boundHttpServer: import('vite').ViteDevServer['httpServer'] = null;

function resolveSelfMcpUrl(): string {
  const address = boundHttpServer?.address();
  if (!address || typeof address === 'string') return 'http://127.0.0.1:5199/api/external-mcp/mcp';
  const isIPv6 = address.family === 'IPv6';
  const host = isIPv6
    ? `[${address.address === '::' ? '::1' : address.address}]`
    : (address.address === '0.0.0.0' ? '127.0.0.1' : address.address);
  return `http://${host}:${address.port}/api/external-mcp/mcp`;
}

let staleCleanup: Promise<void> | null = null;

/** Once per process: drop an `openchatcut` agy MCP entry (and its token) left by a crashed server. */
function cleanupStaleEditorMcp(): Promise<void> {
  staleCleanup ??= inspectAntigravityInstallation()
    .then((installation) => (installation.path ? removeStaleAntigravityMcp(installation.path) : undefined))
    .catch(() => undefined);
  return staleCleanup;
}

function routePath(req: IncomingMessage): string {
  const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
  return pathname.startsWith('/api/antigravity') ? pathname.slice('/api/antigravity'.length) || '/' : pathname;
}

async function handleAntigravityRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const path = routePath(req);
  const probe = { refresh: new URL(req.url ?? '/', 'http://localhost').searchParams.get('refresh') === '1' };
  if (path === '/status' && req.method === 'GET') return sendJson(res, 200, await antigravityStatus(probe));
  if (path === '/models' && req.method === 'GET') return sendJson(res, 200, await antigravityModels(probe));
  // Tool-less one-shot text (generateAgentText fallback): risk-gated, never
  // given the editor MCP; see server/antigravity/text-runner.ts.
  if (path === '/generate-text' && req.method === 'POST') return handleAntigravityTextRequest(req, res);
  // There is deliberately no /turn route: agent turns run only through the
  // server-run executor, which applies the subscription-risk gate and binds
  // the MCP URL to the listening socket rather than a client Host header.
  const known = ['/status', '/models', '/generate-text'];
  if (known.includes(path)) throw new HttpError(405, 'method not allowed');
  throw new HttpError(404, 'not found');
}

function handleFailure(res: ServerResponse, error: unknown): void {
  if (res.headersSent) {
    if (!res.writableEnded && !res.destroyed) res.end();
    return;
  }
  if (error instanceof HttpError) sendJson(res, error.status, { error: error.message });
  else sendJson(res, 500, { error: 'Antigravity request failed.' });
}

export function antigravityAgentPlugin(): Plugin {
  return {
    name: 'openchatcut-antigravity-agent',
    configureServer(server) {
      boundHttpServer = server.httpServer ?? null;
      void cleanupStaleEditorMcp();
      server.middlewares.use('/api/antigravity', (req, res) => {
        void handleAntigravityRequest(req, res).catch((error) => handleFailure(res, error));
      });
    },
  };
}

export async function runServerAntigravityTurn(
  request: AntigravityTurnRequest,
  emit: (event: AntigravityTurnStreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  // The executor already gates the run; repeat it here so no future caller
  // can reach agy (and hand it the MCP token) without the acknowledgement.
  assertRunBackendRiskAcknowledged('antigravity');
  const installation = await inspectAntigravityInstallation();
  if (!installation.path || !installation.supported) throw new HttpError(503, unavailableMessage(installation));
  await runAntigravityTurn(installation.path, request, resolveSelfMcpUrl(), externalMcpToken(), emit, signal);
}
