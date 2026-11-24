import assert from 'node:assert/strict';
import { executeServerAntigravityTurn } from './antigravity-turn.ts';
import { createRunWithCapability, flushRunPersistence } from './store.ts';
import { createAcceptanceLoop } from './acceptance-loop.ts';
import { ToolActivation } from '../../src/agent/tool-activation.ts';
import { ToolFailureTracker } from '../../src/agent/toolFailure.ts';
import { prepareContext } from '../../src/agent/context-compaction.ts';
import type { AgentToolSchema } from '../../src/agent/tool-schema.ts';
import type { AntigravityTurnRequest } from '../../shared/antigravity-agent.ts';
import {
  antigravitySessionKey,
  recallAntigravitySession,
  rememberAntigravitySession,
  resetAntigravitySessionsForTest,
} from '../antigravity/resume-store.ts';

resetAntigravitySessionsForTest();

const schemas: readonly AgentToolSchema[] = [
  { name: 'read_timeline', description: 'Read timeline.', input_schema: { type: 'object', properties: {} } },
  { name: 'split_clip', description: 'Split clip.', input_schema: { type: 'object', properties: {} } },
];
const current = new ToolActivation(schemas, [], ['read_timeline', 'split_clip']);
const run = createRunWithCapability({
  projectId: 'antigravity-turn-verify',
  sessionGeneration: 'gen-1',
  backend: 'antigravity',
  provider: 'gemini',
  model: 'gemini-3.8-flash-high',
}).run;

let lastRequest: AntigravityTurnRequest | null = null;
let prepareContextCalled = false;

try {
  // ── 1. Successful turn with tool execution & session persistence ─────────
  const result = await executeServerAntigravityTurn({
    run,
    messages: [{ role: 'user', content: 'Split clip at 2s.' }],
    instructions: 'Editor system prompt.',
    model: 'gemini-3.8-flash-high',
    reasoningEffort: 'high',
    askOnly: false,
    projectId: run.projectId,
    maxInputTokens: 100_000,
    maxOutputTokens: 2_000,
    contextWindowTokens: 1_048_576,
    contextWindowEstimated: false,
    signal: new AbortController().signal,
    requestIndex: 1,
    activation: {
      current,
      tail: Promise.resolve(),
      followupText: null,
      toolFailures: new ToolFailureTracker(),
      acceptance: createAcceptanceLoop(false, 3),
    },
    approvalMode: 'auto',
  }, {
    prepareContext: async (options) => {
      prepareContextCalled = true;
      return prepareContext(options);
    },
    runTurn: async (request, emit) => {
      lastRequest = request;
      emit({ type: 'session', conversationId: 'conv-test-123' });
      emit({ type: 'thinking-delta', delta: 'Thinking about cut...' });
      emit({ type: 'tool-start', callId: 'call-1', name: 'split_clip', args: { time: 2.0 } });
      emit({ type: 'tool-end', callId: 'call-1', name: 'split_clip', args: { time: 2.0 }, result: '{"split":true}', success: true });
      emit({ type: 'text-delta', delta: 'Clip split at 2s.' });
      emit({
        type: 'context-usage',
        inputTokens: 1250,
        outputTokens: 45,
        contextWindowTokens: 1_048_576,
      });
      emit({ type: 'done' });
    },
  });

  assert.ok(prepareContextCalled, 'prepareContext was called');
  assert.equal(lastRequest?.model, 'gemini-3.8-flash-high');
  assert.equal(lastRequest?.reasoningEffort, 'high');
  assert.equal(lastRequest?.approvalMode, 'auto');
  assert.equal(result.text, 'Clip split at 2s.');
  assert.equal(result.hitMaxTokens, false);
  assert.ok(result.messages.some((m) => m.role === 'assistant' && m.content === 'Clip split at 2s.'));
  assert.ok(result.messages.some((m) => typeof m.content === 'string' && m.content.includes('[tool call: split_clip]')),
    'tool result recorded in message history');

  const sessionKey = antigravitySessionKey({
    projectId: run.projectId,
    sessionGeneration: run.sessionGeneration,
    model: 'gemini-3.8-flash-high',
  });
  assert.equal(recallAntigravitySession(sessionKey), 'conv-test-123',
    'successful turn remembered session for subsequent resume');

  // ── 2. Session resume retry fallback on cold failure ─────────────────────
  // If a remembered session fails without any output, executeServerAntigravityTurn retries cold
  rememberAntigravitySession(sessionKey, 'conv-stale');
  let attemptCount = 0;
  const requestsMade: AntigravityTurnRequest[] = [];

  const retryResult = await executeServerAntigravityTurn({
    run,
    messages: [{ role: 'user', content: 'Follow up.' }],
    instructions: 'Editor system prompt.',
    model: 'gemini-3.8-flash-high',
    askOnly: false,
    projectId: run.projectId,
    maxInputTokens: 100_000,
    maxOutputTokens: 2_000,
    contextWindowTokens: 1_048_576,
    contextWindowEstimated: false,
    signal: new AbortController().signal,
    requestIndex: 2,
    activation: {
      current,
      tail: Promise.resolve(),
      followupText: null,
      toolFailures: new ToolFailureTracker(),
      acceptance: createAcceptanceLoop(false, 3),
    },
  }, {
    runTurn: async (request, emit) => {
      attemptCount += 1;
      requestsMade.push(request);
      if (attemptCount === 1) {
        // First attempt with stale conversationId fails cleanly without output
        // (e.g. CLI reported session not found)
        return;
      }
      // Second attempt without conversationId succeeds
      emit({ type: 'session', conversationId: 'conv-new-456' });
      emit({ type: 'text-delta', delta: 'Recovered successfully.' });
      emit({ type: 'done' });
    },
  });

  assert.equal(attemptCount, 2, 'retried after stale session failure');
  assert.equal(requestsMade[0]?.conversationId, 'conv-stale', 'first attempt used stale session');
  assert.equal(requestsMade[1]?.conversationId, undefined, 'second attempt started cold');
  assert.equal(retryResult.text, 'Recovered successfully.');
  assert.equal(recallAntigravitySession(sessionKey), 'conv-new-456', 'new session remembered');

} finally {
  await flushRunPersistence(run);
  resetAntigravitySessionsForTest();
}

console.log('antigravity-turn.verify: turn execution, context preparation, tool history and resume retry OK');
