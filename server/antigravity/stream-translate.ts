// Translates agy `--output-format stream-json` lines into display events.
// agy 1.4+ emits `{"event": "init" | "step_update" | "result" | "error", ...}`
// lines (verified live against agy 1.5.3); the older Claude-style
// `{"type": ...}` shape is still accepted for compatibility.
import type { AntigravityTurnStreamEvent } from '../../shared/antigravity-agent.ts';

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export interface PendingToolUse {
  readonly name: string;
  readonly args: unknown;
}

/** Per-turn state for the `event` stream shape (main conversation id, text boundaries, last usage). */
export interface AntigravityStreamState {
  conversationId: string | null;
  textStepKey: string | null;
  sawText: boolean;
  textEndsWithNewline: boolean;
  lastUsage: Record<string, unknown> | null;
}

export function createAntigravityStreamState(): AntigravityStreamState {
  return { conversationId: null, textStepKey: null, sawText: false, textEndsWithNewline: true, lastUsage: null };
}

const RUNNING_STEP_STATES = new Set(['ACTIVE', 'PENDING', 'RUNNING', 'WAITING', 'QUEUED', 'GENERATING']);

function textEvent(state: AntigravityStreamState, stepKey: string, delta: string): AntigravityTurnStreamEvent {
  const startsMessage = state.textStepKey !== stepKey;
  const separated = startsMessage && state.sawText && !state.textEndsWithNewline ? `\n\n${delta}` : delta;
  state.textStepKey = stepKey;
  state.sawText = true;
  state.textEndsWithNewline = /\n$/.test(separated);
  return { type: 'text-delta', delta: separated, ...(startsMessage ? { startsMessage: true as const } : {}) };
}

function translateStep(
  step: Record<string, unknown> | null,
  pendingTools: Map<string, PendingToolUse>,
  state: AntigravityStreamState,
): AntigravityTurnStreamEvent[] {
  if (!step) return [];
  const events: AntigravityTurnStreamEvent[] = [];
  const conversationId = text(step.conversation_id);
  const isMain = !state.conversationId || !conversationId || conversationId === state.conversationId;
  const stepKey = `${conversationId}:${String(step.step_index ?? '')}`;
  const usage = record(step.usage);
  if (usage && isMain) state.lastUsage = usage;

  const toolInfo = record(step.tool_info);
  if (step.step_type === 'tool' || text(step.tool_name)) {
    const name = text(step.tool_name) || text(toolInfo?.name) || 'unknown';
    const args = toolInfo?.parameters ?? null;
    const stepState = text(step.state).toUpperCase();
    if (!pendingTools.has(stepKey)) {
      pendingTools.set(stepKey, { name, args });
      events.push({ type: 'tool-start', callId: stepKey, name, args });
    }
    if (!RUNNING_STEP_STATES.has(stepState)) {
      const pending = pendingTools.get(stepKey);
      pendingTools.delete(stepKey);
      const error = toolInfo?.error;
      events.push({
        type: 'tool-end',
        callId: stepKey,
        name: pending?.name ?? name,
        args: pending?.args ?? args,
        result: toolInfo?.output ?? error ?? null,
        success: stepState === 'DONE' && !error,
      });
    }
    return events;
  }

  if (!isMain) return events;
  const thinking = text(step.thinking_delta) || text(step.thinking);
  if (thinking) events.push({ type: 'thinking-delta', delta: thinking });
  const delta = text(step.text_delta);
  if (delta) events.push(textEvent(state, stepKey, delta));
  return events;
}

function translateEventLine(
  line: Record<string, unknown>,
  pendingTools: Map<string, PendingToolUse>,
  state: AntigravityStreamState,
): AntigravityTurnStreamEvent[] {
  switch (line.event) {
    case 'init': {
      const conversationId = text(line.conversation_id);
      if (!conversationId) return [];
      state.conversationId ??= conversationId;
      return [{ type: 'session', conversationId }];
    }
    case 'step_update':
      return translateStep(record(line.step_update), pendingTools, state);
    case 'result': {
      const result = record(line.result) ?? line;
      const events: AntigravityTurnStreamEvent[] = [];
      const usage = state.lastUsage ?? record(result.usage);
      if (usage) {
        events.push({
          type: 'context-usage',
          inputTokens: count(usage.input_tokens) ?? 0,
          outputTokens: count(usage.output_tokens),
          reasoningTokens: count(usage.thinking_tokens),
          cacheReadTokens: count(usage.cache_read_tokens),
        });
      }
      const status = text(result.status).toUpperCase();
      if (status && status !== 'SUCCESS') {
        const message = text(result.error) || text(result.response) || `Antigravity turn ended with status ${status}.`;
        events.push({ type: 'error', message });
      } else if (!state.sawText && text(result.response)) {
        events.push(textEvent(state, 'result', text(result.response)));
      }
      events.push({ type: 'done' });
      return events;
    }
    case 'error': {
      const message = text(line.message) || text(record(line.error)?.message) || text(line.error)
        || 'Antigravity turn failed.';
      return [{ type: 'error', message }, { type: 'done' }];
    }
    default:
      return [];
  }
}

/** Translates one parsed stream-json line into zero or more display events. Exported for verify tests. */
export function translateAntigravityLine(
  line: Record<string, unknown>,
  pendingTools: Map<string, PendingToolUse>,
  state: AntigravityStreamState = createAntigravityStreamState(),
): AntigravityTurnStreamEvent[] {
  if (typeof line.event === 'string') return translateEventLine(line, pendingTools, state);
  const events: AntigravityTurnStreamEvent[] = [];
  const type = line.type;

  // Session / conversation initialization
  if (type === 'system' && (line.subtype === 'init' || line.conversation_id || line.session_id)) {
    const conversationId = String(line.conversation_id || line.session_id || '');
    if (conversationId) events.push({ type: 'session', conversationId });
    return events;
  }
  if (type === 'session' && (line.conversation_id || line.conversationId || line.session_id)) {
    const conversationId = String(line.conversation_id || line.conversationId || line.session_id || '');
    if (conversationId) events.push({ type: 'session', conversationId });
    return events;
  }

  // Assistant message output
  if (type === 'assistant') {
    const message = record(line.message);
    const content = array(message?.content ?? line.content);
    let startsText = true;
    let startsThinking = true;

    if (content.length > 0) {
      for (const block of content) {
        const b = record(block);
        if (!b) continue;
        if (b.type === 'thinking' && typeof b.thinking === 'string' && b.thinking) {
          events.push({
            type: 'thinking-delta',
            delta: b.thinking,
            ...(startsThinking ? { startsMessage: true as const } : {}),
          });
          startsThinking = false;
        } else if (b.type === 'text' && typeof b.text === 'string' && b.text) {
          events.push({
            type: 'text-delta',
            delta: b.text,
            ...(startsText ? { startsMessage: true as const } : {}),
          });
          startsText = false;
        } else if (b.type === 'tool_use' && typeof b.id === 'string' && typeof b.name === 'string') {
          pendingTools.set(b.id, { name: b.name, args: b.input });
          events.push({ type: 'tool-start', callId: b.id, name: b.name, args: b.input });
        }
      }
    } else if (typeof line.text === 'string' && line.text) {
      events.push({ type: 'text-delta', delta: line.text, startsMessage: true });
    }
    return events;
  }

  // Direct text/thinking chunk
  if (type === 'text-delta' || type === 'text') {
    const delta = typeof line.delta === 'string' ? line.delta : typeof line.text === 'string' ? line.text : '';
    if (delta) events.push({ type: 'text-delta', delta });
    return events;
  }
  if (type === 'thinking-delta' || type === 'thinking') {
    const delta = typeof line.delta === 'string' ? line.delta : typeof line.thinking === 'string' ? line.thinking : '';
    if (delta) events.push({ type: 'thinking-delta', delta });
    return events;
  }

  // Tool execution
  if (type === 'tool_use' || type === 'tool-start') {
    const id = String(line.id || line.callId || '');
    const name = String(line.name || '');
    const input = line.input ?? line.args;
    if (id && name) {
      pendingTools.set(id, { name, args: input });
      events.push({ type: 'tool-start', callId: id, name, args: input });
    }
    return events;
  }

  if (type === 'user') {
    const message = record(line.message);
    const content = array(message?.content ?? line.content);
    for (const block of content) {
      const b = record(block);
      if (!b || b.type !== 'tool_result' || typeof b.tool_use_id !== 'string') continue;
      const pending = pendingTools.get(b.tool_use_id);
      pendingTools.delete(b.tool_use_id);
      events.push({
        type: 'tool-end',
        callId: b.tool_use_id,
        name: pending?.name ?? 'unknown',
        args: pending?.args ?? null,
        result: b.content,
        success: b.is_error !== true,
      });
    }
    return events;
  }

  if (type === 'tool_result' || type === 'tool-end') {
    const id = String(line.tool_use_id || line.callId || '');
    if (id) {
      const pending = pendingTools.get(id);
      pendingTools.delete(id);
      events.push({
        type: 'tool-end',
        callId: id,
        name: pending?.name ?? String(line.name || 'unknown'),
        args: pending?.args ?? line.args ?? null,
        result: line.content ?? line.result,
        success: line.is_error !== true && line.success !== false,
      });
    }
    return events;
  }

  // Result / Terminal
  if (type === 'result') {
    const usage = record(line.modelUsage ?? line.usage);
    const modelKey = usage ? Object.keys(usage)[0] : undefined;
    const modelUsage = modelKey && record(usage![modelKey]) ? record(usage![modelKey]) : usage;
    if (modelUsage) {
      events.push({
        type: 'context-usage',
        inputTokens: typeof modelUsage.inputTokens === 'number' ? modelUsage.inputTokens : 0,
        outputTokens: typeof modelUsage.outputTokens === 'number' ? modelUsage.outputTokens : undefined,
        contextWindowTokens: typeof modelUsage.contextWindow === 'number' ? modelUsage.contextWindow : undefined,
        cacheReadTokens: typeof modelUsage.cacheReadInputTokens === 'number'
          ? modelUsage.cacheReadInputTokens
          : typeof modelUsage.cacheReadTokens === 'number' ? modelUsage.cacheReadTokens : undefined,
      });
    }
    if (line.is_error === true || (line.subtype && line.subtype !== 'success')) {
      const message = typeof line.result === 'string' && line.result
        ? line.result
        : typeof line.error === 'string' && line.error
          ? line.error
          : 'Antigravity turn failed.';
      events.push({ type: 'error', message });
    }
    events.push({ type: 'done' });
    return events;
  }

  if (type === 'error') {
    const message = typeof line.message === 'string' ? line.message : 'Antigravity turn failed.';
    events.push({ type: 'error', message });
    events.push({ type: 'done' });
    return events;
  }

  return events;
}
