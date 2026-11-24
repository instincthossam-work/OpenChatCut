// Folds agy print-mode output into the final answer text of a one-shot
// completion. Accepts the agy 1.4+ `--output-format stream-json` event lines
// (`init` / `step_update` / `result` / `error`), the older Claude-style
// `{"type": ...}` lines, and the single object printed by `--output-format json`.

export interface AntigravityTextTranscript {
  conversationId: string | null;
  /** Main-conversation text deltas, in order. */
  streamed: string;
  lastStepKey: string | null;
  /** Final answer reported by the result line, when present. */
  response: string | null;
  sawResult: boolean;
  error: string | null;
}

export function createAntigravityTextTranscript(): AntigravityTextTranscript {
  return { conversationId: null, streamed: '', lastStepKey: null, response: null, sawResult: false, error: null };
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function appendStep(transcript: AntigravityTextTranscript, stepKey: string, delta: string): void {
  if (!delta) return;
  const separate = transcript.lastStepKey !== null && transcript.lastStepKey !== stepKey
    && transcript.streamed && !transcript.streamed.endsWith('\n');
  transcript.streamed += separate ? `\n\n${delta}` : delta;
  transcript.lastStepKey = stepKey;
}

function applyResult(transcript: AntigravityTextTranscript, result: Record<string, unknown>): void {
  transcript.sawResult = true;
  const status = (text(result.status) || text(result.subtype)).toUpperCase();
  const failed = result.is_error === true || (status !== '' && status !== 'SUCCESS');
  const answer = text(result.response) || text(result.result);
  if (failed) {
    transcript.error = text(result.error) || text(record(result.error)?.message) || answer
      || `Antigravity turn ended with status ${status || 'ERROR'}.`;
    return;
  }
  if (answer) transcript.response = answer;
}

function applyEventLine(transcript: AntigravityTextTranscript, line: Record<string, unknown>): void {
  switch (line.event) {
    case 'init':
      transcript.conversationId ??= text(line.conversation_id) || null;
      return;
    case 'step_update': {
      const step = record(line.step_update);
      if (!step || step.step_type === 'tool' || text(step.tool_name)) return;
      const conversationId = text(step.conversation_id);
      if (transcript.conversationId && conversationId && conversationId !== transcript.conversationId) return;
      appendStep(transcript, `${conversationId}:${String(step.step_index ?? '')}`, text(step.text_delta));
      return;
    }
    case 'result':
      applyResult(transcript, record(line.result) ?? line);
      return;
    case 'error':
      transcript.error = text(line.message) || text(record(line.error)?.message) || text(line.error)
        || 'Antigravity turn failed.';
      return;
    default:
  }
}

function applyTypeLine(transcript: AntigravityTextTranscript, line: Record<string, unknown>): void {
  if (line.type === 'assistant') {
    const message = record(line.message);
    const blocks = Array.isArray(message?.content) ? message.content : [];
    for (const [index, block] of blocks.entries()) {
      const shaped = record(block);
      if (shaped?.type === 'text') appendStep(transcript, `assistant:${transcript.streamed.length}:${index}`, text(shaped.text));
    }
    return;
  }
  if (line.type === 'text' || line.type === 'text-delta') {
    transcript.streamed += text(line.delta) || text(line.text);
    return;
  }
  if (line.type === 'result') {
    applyResult(transcript, line);
    return;
  }
  if (line.type === 'error') transcript.error = text(line.message) || 'Antigravity turn failed.';
}

/** Fold one raw stdout line into the transcript (non-JSON lines are ignored). */
export function collectAntigravityTextLine(transcript: AntigravityTextTranscript, rawLine: string): void {
  const trimmed = rawLine.trim();
  if (!trimmed.startsWith('{')) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return;
  }
  const line = record(parsed);
  if (!line) return;
  if (typeof line.event === 'string') applyEventLine(transcript, line);
  else if (typeof line.type === 'string') applyTypeLine(transcript, line);
  else if (typeof line.response === 'string' || typeof line.status === 'string') applyResult(transcript, line);
}

/** Final text (the result's answer, else the streamed main-conversation text), trailing whitespace trimmed. */
export function antigravityTextResult(transcript: AntigravityTextTranscript): { text: string; error: string | null } {
  if (transcript.error) return { text: '', error: transcript.error };
  const answer = transcript.response?.trim() ? transcript.response : transcript.streamed;
  return { text: answer.replace(/\s+$/, ''), error: null };
}

/** Parse a complete stdout capture (verify/test helper). */
export function parseAntigravityTextOutput(stdout: string): { text: string; error: string | null } {
  const transcript = createAntigravityTextTranscript();
  for (const line of stdout.split(/\r?\n/)) collectAntigravityTextLine(transcript, line);
  // `--output-format json` may pretty-print its single object across lines.
  if (!transcript.sawResult && !transcript.streamed && !transcript.error) {
    collectAntigravityTextLine(transcript, stdout.replace(/\r?\n/g, ' '));
  }
  return antigravityTextResult(transcript);
}
