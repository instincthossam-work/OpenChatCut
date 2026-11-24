// `generateAgentText` fallback for subscription-only setups: when no API model
// is configured but the Google Antigravity CLI backend is available, one-shot
// generations (translation, highlights, shorts, prompt enhancement, …) run as a
// tool-less agy completion on the server (POST /api/antigravity/generate-text).
import type {
  AntigravityGenerateTextRequest,
  AntigravityGenerateTextResponse,
} from '../../../shared/antigravity-agent';
import { getActiveAgentModelChoice, getAgentModelSnapshot, type AgentModelChoice } from '../model-selection';

export const ANTIGRAVITY_GENERATE_TEXT_PATH = '/api/antigravity/generate-text';
/** Headroom over the server-side agy limit for process start/teardown and the HTTP round trip. */
const RESPONSE_GRACE_MS = 30_000;

/** The Antigravity choice to fall back to: the active one, else any available one. */
export function antigravityGenerationChoice(): AgentModelChoice | undefined {
  const active = getActiveAgentModelChoice();
  if (active?.backend === 'antigravity') return active;
  return getAgentModelSnapshot().choices.find((choice) => choice.backend === 'antigravity');
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function partText(part: unknown): string {
  if (typeof part === 'string') return part;
  const shaped = record(part);
  if (!shaped) return '';
  if (shaped.type === 'text' && typeof shaped.text === 'string') return shaped.text;
  if (shaped.type === 'image' || shaped.type === 'file') return '[attachment omitted: not supported by this backend]';
  return '';
}

function messageText(content: unknown): string {
  if (typeof content === 'string') return content;
  return Array.isArray(content) ? content.map(partText).filter(Boolean).join('\n') : '';
}

/** Flatten `prompt` or AI SDK style `messages` into the single prompt agy receives on stdin. */
export function serializeGenerationPrompt(prompt: string | undefined, messages: readonly unknown[] | undefined): string {
  if (!messages?.length) return prompt ?? '';
  const rendered = messages.flatMap((message) => {
    const shaped = record(message);
    const text = messageText(shaped?.content).trim();
    if (!text) return [];
    const role = typeof shaped?.role === 'string' ? shaped.role : 'user';
    return [{ role, text }];
  });
  if (rendered.length === 1 && rendered[0]!.role === 'user') return rendered[0]!.text;
  return rendered.map(({ role, text }) => `[${role}]\n${text}`).join('\n\n');
}

export async function generateAntigravityText(
  choice: AgentModelChoice,
  options: { system?: string; prompt?: string; messages?: readonly unknown[]; timeoutMs: number },
): Promise<string> {
  const body: AntigravityGenerateTextRequest = {
    system: options.system ?? '',
    prompt: serializeGenerationPrompt(options.prompt, options.messages),
    model: choice.requestModel ?? choice.model,
    ...(choice.reasoningEffort ? { reasoningEffort: choice.reasoningEffort } : {}),
    timeoutMs: options.timeoutMs,
  };
  const response = await fetch(ANTIGRAVITY_GENERATE_TEXT_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(options.timeoutMs + RESPONSE_GRACE_MS),
  });
  let parsed: AntigravityGenerateTextResponse | null = null;
  try {
    parsed = await response.json() as AntigravityGenerateTextResponse;
  } catch {
    // Reported below with the HTTP status.
  }
  if (response.ok && parsed && 'text' in parsed && typeof parsed.text === 'string') return parsed.text;
  const message = parsed && 'error' in parsed && typeof parsed.error === 'string' ? parsed.error.trim() : '';
  throw new Error(message || `${response.status} ${response.statusText || 'Antigravity text generation failed'}`);
}
