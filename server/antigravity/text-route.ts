// POST /api/antigravity/generate-text — one tool-less completion through agy
// for the editor's `generateAgentText` fallback when no API key is configured.
// Like every /api write mount it sits behind the global request-shape gate
// (loopback + same-origin; server/plugins/request-shape-gate.ts).
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AntigravityGenerateTextResponse } from '../../shared/antigravity-agent.ts';
import { getKey } from '../keystore.ts';
import {
  AntigravityTextError,
  clampTextTimeout,
  generateAntigravityText,
  type AntigravityTextOptions,
  type AntigravityTextRequest,
} from './text-runner.ts';

const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_SYSTEM_CHARS = 1024 * 1024;
const MAX_PROMPT_CHARS = 4 * 1024 * 1024;

class TextRequestError extends Error {}

function sendJson(res: ServerResponse, status: number, body: AntigravityGenerateTextResponse): void {
  if (res.writableEnded || res.destroyed) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJsonObject(req: IncomingMessage): Promise<Record<string, unknown>> {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > MAX_BODY_BYTES) throw new TextRequestError('request body too large');
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    total += buffer.length;
    if (total > MAX_BODY_BYTES) throw new TextRequestError('request body too large');
    chunks.push(buffer);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
  } catch {
    throw new TextRequestError('body must be JSON');
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TextRequestError('body must be a JSON object');
  }
  return parsed as Record<string, unknown>;
}

function optionalId(value: unknown, field: string, pattern: RegExp, fallbackKey: 'ANTIGRAVITY_MODEL' | 'ANTIGRAVITY_REASONING_EFFORT'): string | undefined {
  if (value === undefined || value === null || value === '') {
    const saved = getKey(fallbackKey).trim();
    return pattern.test(saved) ? saved : undefined;
  }
  if (typeof value !== 'string' || !pattern.test(value.trim())) throw new TextRequestError(`${field} is invalid`);
  return value.trim();
}

export function parseAntigravityTextRequest(body: Record<string, unknown>): AntigravityTextRequest {
  const system = body.system === undefined ? '' : body.system;
  if (typeof system !== 'string' || system.length > MAX_SYSTEM_CHARS) throw new TextRequestError('system is invalid');
  const prompt = body.prompt;
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT_CHARS) {
    throw new TextRequestError('prompt is invalid');
  }
  // Model ids from `agy models` (e.g. "gemini-3-flash", "Gemini 3.8 Flash (High)").
  const model = optionalId(body.model, 'model', /^[\w .:()/+-]{1,256}$/, 'ANTIGRAVITY_MODEL');
  const reasoningEffort = optionalId(body.reasoningEffort, 'reasoningEffort', /^[A-Za-z0-9_-]{1,64}$/, 'ANTIGRAVITY_REASONING_EFFORT');
  return {
    system,
    prompt,
    ...(model ? { model } : {}),
    ...(reasoningEffort ? { reasoningEffort } : {}),
    timeoutMs: clampTextTimeout(body.timeoutMs),
  };
}

/** Handle one generate-text request; never throws (every failure becomes a JSON error response). */
export async function handleAntigravityTextRequest(
  req: IncomingMessage,
  res: ServerResponse,
  options: AntigravityTextOptions = {},
): Promise<void> {
  const controller = new AbortController();
  // The browser gave up (timeout, navigation): stop agy too.
  const onClose = () => { if (!res.writableEnded) controller.abort(); };
  res.once('close', onClose);
  try {
    const request = parseAntigravityTextRequest(await readJsonObject(req));
    const text = await generateAntigravityText(request, controller.signal, options);
    sendJson(res, 200, { text });
  } catch (error) {
    if (error instanceof TextRequestError) sendJson(res, 400, { error: error.message, code: 'bad_request' });
    else if (error instanceof AntigravityTextError) sendJson(res, error.status, { error: error.message, code: error.code });
    else sendJson(res, 500, { error: 'Antigravity request failed.', code: 'cli_failed' });
  } finally {
    res.off('close', onClose);
  }
}
