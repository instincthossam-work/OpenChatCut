import type { ModelMessage } from 'ai';
import { runServerAntigravityTurn } from '../plugins/antigravity-agent.ts';
import type { AntigravityTurnRequest, AntigravityTurnStreamEvent } from '../../shared/antigravity-agent.ts';
import {
  prepareContext,
  serializeMessagesForPrompt,
  type AgentContextUsage,
} from '../../src/agent/context-compaction.ts';
import { summarizeConversation } from '../../src/agent/context-summary.ts';
import { codexToolHistoryEntry } from '../../src/agent/codex/tool-history.ts';
import {
  persistServerCheckpoint,
  pushRunEvent,
  recordServerContextUsage,
  type ServerRun,
} from './store.ts';
import { flushTextEvents, flushThinkingEvents, serverRunTextMetadata, type ActivationState } from './executor.ts';
import {
  antigravitySessionKey,
  forgetAntigravitySession,
  recallAntigravitySession,
  rememberAntigravitySession,
} from '../antigravity/resume-store.ts';

const ANTIGRAVITY_TURN_TIMEOUT_MS = 600_000;

export interface ServerAntigravityTurnInput {
  readonly run: ServerRun;
  readonly messages: readonly ModelMessage[];
  readonly instructions: string;
  readonly model: string;
  readonly reasoningEffort?: string | null;
  readonly askOnly: boolean;
  readonly projectId: string;
  readonly maxInputTokens: number;
  readonly maxOutputTokens: number;
  readonly contextWindowTokens: number;
  readonly contextWindowEstimated: boolean;
  readonly signal: AbortSignal;
  readonly activation: ActivationState;
  readonly requestIndex: number;
  readonly approvalMode?: 'manual' | 'auto';
}

export interface ServerAntigravityTurnDeps {
  readonly prepareContext?: typeof prepareContext;
  readonly runTurn?: (
    request: AntigravityTurnRequest,
    emit: (event: AntigravityTurnStreamEvent) => void,
    signal: AbortSignal,
  ) => Promise<void>;
}

async function summarizeWithAntigravity(
  input: ServerAntigravityTurnInput,
  prompt: string,
  maxOutputTokens: number,
  systemPrompt: string,
  runTurn: NonNullable<ServerAntigravityTurnDeps['runTurn']>,
): Promise<string> {
  const requestId = `summary-${input.run.id}-${input.requestIndex}-${crypto.randomUUID().slice(0, 8)}`;
  let text = '';
  await runTurn(
    {
      requestId,
      system: systemPrompt,
      prompt,
      projectId: input.projectId,
      ...(input.model ? { model: input.model } : {}),
      askOnly: true,
    },
    (event) => {
      if (event.type === 'text-delta') text += event.delta;
    },
    input.signal,
  );
  if (!text.trim()) throw new Error('Antigravity context summary returned no text.');
  return text.slice(0, maxOutputTokens * 4);
}

function usageFromAntigravityEvent(
  event: Extract<AntigravityTurnStreamEvent, { type: 'context-usage' }>,
  prepared: { usage: AgentContextUsage },
  requestIndex: number,
): AgentContextUsage {
  return {
    ...prepared.usage,
    inputTokens: event.inputTokens,
    outputTokens: event.outputTokens,
    reasoningTokens: event.reasoningTokens,
    noCacheInputTokens: event.noCacheInputTokens,
    cacheReadTokens: event.cacheReadTokens,
    contextWindowTokens: event.contextWindowTokens ?? prepared.usage.contextWindowTokens,
    contextWindowEstimated: event.contextWindowTokens === undefined
      ? prepared.usage.contextWindowEstimated
      : false,
    requestIndex,
    attemptIndex: 0,
    isEstimated: false,
  };
}

function withTimeout(promise: Promise<void>, timeoutMs: number, onTimeout: () => void): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      onTimeout();
      reject(new Error(`Antigravity turn timed out after ${Math.round(timeoutMs / 1000)}s.`));
    }, timeoutMs);
    promise.then(
      () => { clearTimeout(timer); resolve(); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

export async function executeServerAntigravityTurn(
  input: ServerAntigravityTurnInput,
  deps: ServerAntigravityTurnDeps = {},
): Promise<{
  messages: ModelMessage[];
  text: string;
  continued: boolean;
  followupText: string | null;
  hitMaxTokens: boolean;
}> {
  const runTurn = deps.runTurn ?? runServerAntigravityTurn;
  const resumeKey = antigravitySessionKey({
    projectId: input.projectId,
    sessionGeneration: input.run.sessionGeneration,
    model: input.model,
  });

  const prepared = await (deps.prepareContext ?? prepareContext)({
    messages: [...input.messages],
    system: input.instructions,
    modelId: input.model,
    contextWindowTokens: input.contextWindowTokens,
    contextWindowEstimated: input.contextWindowEstimated,
    maxInputTokens: input.maxInputTokens,
    maxOutputTokens: input.maxOutputTokens,
    requestOverheadTokens: 0,
    summarize: (messages) => summarizeConversation(
      messages,
      input.contextWindowTokens,
      input.maxInputTokens,
      input.maxOutputTokens,
      (prompt, maxOutputTokens, systemPrompt) => {
        if (!systemPrompt) throw new Error('Context summary system prompt is unavailable.');
        return summarizeWithAntigravity(input, prompt, maxOutputTokens, systemPrompt, runTurn);
      },
    ),
  });

  if (prepared.checkpoint) {
    forgetAntigravitySession(resumeKey);
    await persistServerCheckpoint(input.run, prepared.checkpoint);
  }

  const rememberedConversationId = recallAntigravitySession(resumeKey);
  const prompt = serializeMessagesForPrompt([...prepared.messages]);
  const requestId = `run-${input.run.id}-${input.requestIndex}`;

  let text = '';
  let pending = '';
  let pendingThinking = '';
  let done = false;
  let cliConversationId: string | null = null;
  let errorMessage: string | null = null;
  let turnError: Error | null = null;
  const toolHistory: ModelMessage[] = [];
  const pendingArgs = new Map<string, { readonly name: string; readonly args: unknown }>();

  pushRunEvent(input.run, 'text-start', {});

  const attempt = async (conversationId: string | null): Promise<void> => {
    const controller = new AbortController();
    const abortTurn = () => { controller.abort(input.signal.reason); };
    input.signal.addEventListener('abort', abortTurn, { once: true });

    const request: AntigravityTurnRequest = {
      requestId,
      system: input.instructions,
      prompt,
      projectId: input.projectId,
      ...(input.model ? { model: input.model } : {}),
      ...(input.reasoningEffort ? { reasoningEffort: input.reasoningEffort } : {}),
      ...(conversationId ? { conversationId } : {}),
      ...(input.approvalMode ? { approvalMode: input.approvalMode } : {}),
      askOnly: input.askOnly,
    };

    const emit = (event: AntigravityTurnStreamEvent): void => {
      switch (event.type) {
        case 'session':
          cliConversationId = event.conversationId;
          break;
        case 'text-delta':
          text += event.delta;
          pending = flushTextEvents(input.run, pending + event.delta, false);
          break;
        case 'thinking-delta':
          pendingThinking = flushThinkingEvents(input.run, pendingThinking + event.delta, false);
          break;
        case 'tool-start':
          pendingArgs.set(event.callId, { name: event.name, args: event.args });
          break;
        case 'tool-end': {
          const cached = pendingArgs.get(event.callId);
          pendingArgs.delete(event.callId);
          toolHistory.push(codexToolHistoryEntry(
            { name: cached?.name ?? event.name, args: cached?.args ?? event.args },
            { success: event.success !== false, result: event.result },
          ));
          break;
        }
        case 'context-usage':
          recordServerContextUsage(
            input.run,
            usageFromAntigravityEvent(event, prepared, input.requestIndex),
            0,
            0,
          );
          break;
        case 'error':
          errorMessage = event.message;
          break;
        case 'done':
          done = true;
          break;
        default:
          break;
      }
    };

    try {
      await withTimeout(
        runTurn(request, emit, controller.signal),
        ANTIGRAVITY_TURN_TIMEOUT_MS,
        () => { controller.abort(new Error('Antigravity turn timed out.')); },
      );
    } catch (error) {
      turnError = error instanceof Error ? error : new Error(String(error));
    } finally {
      input.signal.removeEventListener('abort', abortTurn);
    }
  };

  await attempt(rememberedConversationId);

  // If resumed session failed without output, retry once cold
  if (rememberedConversationId && !input.signal.aborted && !text && !toolHistory.length && !done) {
    forgetAntigravitySession(resumeKey);
    turnError = null;
    errorMessage = null;
    cliConversationId = null;
    pendingArgs.clear();
    await attempt(null);
  }

  if (turnError || errorMessage || !done) {
    forgetAntigravitySession(resumeKey);
  } else if (cliConversationId) {
    rememberAntigravitySession(resumeKey, cliConversationId);
  }

  flushTextEvents(input.run, pending, true);
  flushThinkingEvents(input.run, pendingThinking, true);
  pushRunEvent(input.run, 'text-end', serverRunTextMetadata(text));

  if (turnError) throw turnError;
  if (errorMessage) throw new Error(errorMessage);
  if (!done) throw new Error('Antigravity turn ended without a terminal event.');

  const messages: ModelMessage[] = [
    ...prepared.messages,
    ...(text ? [{ role: 'assistant', content: text } as ModelMessage] : []),
    ...toolHistory,
  ];

  return {
    messages,
    text,
    continued: false,
    followupText: input.activation.followupText,
    hitMaxTokens: false,
  };
}
