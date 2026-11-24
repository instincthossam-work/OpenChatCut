// generateAgentText routes to the Antigravity (agy) text endpoint when no API
// model is configured but the Antigravity backend is available, and keeps the
// API path when an API model exists.
import assert from 'node:assert/strict';
import { generateAgentText, generationTimeoutMs } from '../client';
import { applyAgentModelStatus, applyAntigravityAgentStatus, getActiveAgentModelChoice } from '../model-selection';
import { ANTIGRAVITY_GENERATE_TEXT_PATH, serializeGenerationPrompt } from './generate-text';
import { llmProviderConfigNames } from '../../../shared/llm-providers';

interface Call { url: string; body: Record<string, unknown> | null }
const calls: Call[] = [];
let antigravityReply: () => Response = () => Response.json({ text: 'أهلاً يا جماعة' });

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input);
  const raw = init?.body ?? (input instanceof Request ? await input.text() : null);
  let body: Record<string, unknown> | null = null;
  try { body = typeof raw === 'string' ? JSON.parse(raw) as Record<string, unknown> : null; } catch { body = null; }
  calls.push({ url, body });
  if (url === ANTIGRAVITY_GENERATE_TEXT_PATH) return antigravityReply();
  // API provider proxy: a non-retryable failure keeps the check fast.
  return Response.json({ error: { message: 'stub: no real provider in verify' } }, { status: 400 });
}) as typeof fetch;

// ── 1. Prompt serialization ─────────────────────────────────────────────────
assert.equal(serializeGenerationPrompt('plain prompt', undefined), 'plain prompt');
assert.equal(serializeGenerationPrompt(undefined, [{ role: 'user', content: 'only user' }]), 'only user');
assert.equal(
  serializeGenerationPrompt(undefined, [
    { role: 'user', content: [{ type: 'image', image: 'data:image/png;base64,AAAA' }, { type: 'text', text: 'make a shader' }] },
  ]),
  '[attachment omitted: not supported by this backend]\nmake a shader',
);
assert.equal(
  serializeGenerationPrompt(undefined, [
    { role: 'user', content: 'Q1' }, { role: 'assistant', content: [{ type: 'text', text: 'A1' }] }, { role: 'user', content: 'Q2' },
  ]),
  '[user]\nQ1\n\n[assistant]\nA1\n\n[user]\nQ2',
);

// ── 2. Subscription-only setup: no API choice, Antigravity available ────────
applyAgentModelStatus({}, {});
applyAntigravityAgentStatus(
  { installed: true, version: '1.5.5', path: 'C:\\agy\\agy.exe', supported: true, authenticated: true, account: { loggedIn: true } },
  'gemini-3-flash',
  'high',
  [{
    id: 'gemini-3-flash', label: 'Gemini 3 Flash', isDefault: true, supportsTools: true, supportsVision: true,
    contextWindowTokens: 1_048_576, maxInputTokens: 1_000_000, maxOutputTokens: 65_536,
    supportedReasoningEfforts: ['low', 'medium', 'high'],
  }],
  true,
);
assert.equal(getActiveAgentModelChoice()?.backend, 'antigravity');

const translated = await generateAgentText({ system: 'Translate to Egyptian Arabic.', prompt: 'Hello everyone', maxOutputTokens: 8000 });
assert.equal(translated, 'أهلاً يا جماعة');
assert.equal(calls.length, 1, 'exactly one request');
assert.equal(calls[0]!.url, ANTIGRAVITY_GENERATE_TEXT_PATH, 'routed to the agy fallback');
assert.deepEqual(calls[0]!.body, {
  system: 'Translate to Egyptian Arabic.',
  prompt: 'Hello everyone',
  model: 'gemini-3-flash',
  reasoningEffort: 'high',
  timeoutMs: generationTimeoutMs(8000),
});

await generateAgentText({
  system: 'Write GLSL.',
  messages: [{ role: 'user', content: [{ type: 'text', text: 'a glowing ring' }] }],
  maxOutputTokens: 400,
});
assert.equal(calls.at(-1)!.body?.prompt, 'a glowing ring', 'messages are serialized into the prompt');
assert.equal(calls.at(-1)!.body?.timeoutMs, generationTimeoutMs(400));

antigravityReply = () => Response.json(
  { error: 'Terms of service risk not acknowledged for Antigravity. Please review and acknowledge in Settings.', code: 'risk_not_acknowledged' },
  { status: 403 },
);
await assert.rejects(
  generateAgentText({ prompt: 'x', maxOutputTokens: 100 }),
  /Terms of service risk not acknowledged for Antigravity/,
  'server error message is surfaced',
);
antigravityReply = () => new Response('<html>bad gateway</html>', { status: 502, statusText: 'Bad Gateway' });
await assert.rejects(generateAgentText({ prompt: 'x', maxOutputTokens: 100 }), /502 Bad Gateway/);

// ── 3. An API model exists: the API path is unchanged (no agy call) ─────────
const anthropic = llmProviderConfigNames('anthropic');
applyAgentModelStatus({ [anthropic.apiKey]: { configured: true } }, {});
const before = calls.filter((call) => call.url === ANTIGRAVITY_GENERATE_TEXT_PATH).length;
await assert.rejects(generateAgentText({ prompt: 'hello', maxOutputTokens: 100 }));
assert.equal(calls.filter((call) => call.url === ANTIGRAVITY_GENERATE_TEXT_PATH).length, before, 'no agy fallback call');
assert.ok(calls.some((call) => call.url.includes('/llm')), 'went through the API provider proxy');

console.log('generate-text.verify: agy fallback routing, prompt serialization, error surfacing and API-path preservation OK');
