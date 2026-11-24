import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { AntigravityTurnRequest, AntigravityTurnStreamEvent } from '../../shared/antigravity-agent.ts';
import { antigravityCommand } from './command.ts';
import { childEnvironment, killProcessTree } from './child-env.ts';
import { acquireEditorMcp, MCP_SERVER_NAME, type AntigravityCommandBuilder } from './mcp-lease.ts';
import { createAntigravityStreamState, translateAntigravityLine, type PendingToolUse } from './stream-translate.ts';

export { childEnvironment } from './child-env.ts';
export { MCP_SERVER_NAME } from './mcp-lease.ts';
export { translateAntigravityLine, type PendingToolUse } from './stream-translate.ts';

/** agy's own limit, a backstop behind the server-run timeout (server/agent-runs/antigravity-turn.ts). */
const PRINT_TIMEOUT = '600s';

export const RUNTIME_RULES = [
  'You are the built-in Agent inside the OpenChatCut video editor, driving the currently open project',
  `through the "${MCP_SERVER_NAME}" MCP server. Those tools are the only supported way to read or change the project.`,
  'Call begin_edit_session before editing, keep its editSessionId for every editor tool call, and',
  'finish with review_edit_session. Do not claim an edit succeeded before that returns applied.',
  'Session setup is once per turn: call target_project at most once, then begin_edit_session at most once.',
  'If begin_edit_session reports a session is already active, reuse that session — do not open another.',
  'Never end a turn with an edit session still open. Every session you begin must terminate: call',
  'review_edit_session when the edit is ready, or discard_edit_session if you are abandoning the work.',
  'Run live-project tools (import_media, finalize_uploaded_asset, download_media, render and export)',
  'BEFORE you call begin_edit_session: they change stored project state, which deliberately invalidates any draft that is already open.',
].join(' ');

export function antigravityFullPrompt(request: AntigravityTurnRequest): string {
  return request.system
    ? `${RUNTIME_RULES}\n\n${request.system}\n\nUser request:\n${request.prompt}`
    : `${RUNTIME_RULES}\n\nUser request:\n${request.prompt}`;
}

export interface AntigravityTurnInvocation {
  readonly args: string[];
  /** One NDJSON line for `--input-format stream-json` (agy 1.5: `{"event":"user","message":{"content":...}}`). */
  readonly stdin: string;
}

/**
 * The prompt (runtime rules + system prompt + serialized history) can be
 * megabytes, far past Windows' ~32 KB command-line limit, so it is never put
 * on argv: it travels as one NDJSON message on stdin and stdin is then closed,
 * which makes agy exit after that single turn.
 */
export function antigravityTurnInvocation(request: AntigravityTurnRequest): AntigravityTurnInvocation {
  const args = [
    // Print mode with an empty argv prompt: the real prompt is read from stdin.
    '--print', '',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    // Headless turns cannot answer permission prompts. Auto-approve, but keep
    // agy's own terminal confined (--sandbox) and run it in an empty scratch
    // dir (see runAntigravityTurn): editor work goes through the MCP tools.
    '--dangerously-skip-permissions',
    '--sandbox',
    '--disable-slash-commands',
    '--print-timeout', PRINT_TIMEOUT,
  ];
  if (request.model) args.push('--model', request.model);
  if (request.reasoningEffort) args.push('--effort', request.reasoningEffort);
  if (request.conversationId) args.push('--conversation', request.conversationId);
  const stdin = `${JSON.stringify({ event: 'user', message: { role: 'user', content: antigravityFullPrompt(request) } })}\n`;
  return { args, stdin };
}

/** argv for a turn (the prompt itself is on stdin; see antigravityTurnInvocation). */
export function antigravityCommandArgs(request: AntigravityTurnRequest): string[] {
  return antigravityTurnInvocation(request).args;
}

export interface AntigravityTurnOptions {
  /** Test seam: how agy is launched (production: antigravityCommand). */
  readonly command?: AntigravityCommandBuilder;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function streamAgyTurn(
  agyPath: string,
  request: AntigravityTurnRequest,
  scratchDir: string,
  emit: (event: AntigravityTurnStreamEvent) => void,
  signal: AbortSignal,
  builder: AntigravityCommandBuilder,
): Promise<void> {
  const fail = (message: string) => {
    if (signal.aborted) return;
    emit({ type: 'error', message });
    emit({ type: 'done' });
  };
  const invocation = antigravityTurnInvocation(request);
  const command = builder(agyPath, invocation.args);
  let child: ChildProcess;
  try {
    child = spawn(command.executable, [...command.args], {
      cwd: scratchDir,
      env: childEnvironment(),
      windowsHide: true,
      windowsVerbatimArguments: command.windowsVerbatimArguments,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (error) {
    fail(`Antigravity CLI could not start: ${errorText(error)}`);
    return;
  }

  // Listeners first: a spawn failure (ENOENT, EACCES, …) is an 'error' event,
  // and an unhandled one would crash the whole server process.
  const settled = new Promise<{ code: number | null; spawnError?: Error }>((resolve) => {
    child.once('error', (error) => resolve({ code: null, spawnError: error }));
    child.once('close', (code) => resolve({ code }));
  });
  const onAbort = () => { killProcessTree(child); };
  signal.addEventListener('abort', onAbort, { once: true });
  if (signal.aborted) onAbort();

  const pendingTools = new Map<string, PendingToolUse>();
  const streamState = createAntigravityStreamState();
  let sawResult = false;
  let stderrTail = '';
  let emitError: unknown = null;

  child.stdin?.on('error', () => { /* agy may exit before reading stdin (EPIPE) */ });
  child.stderr?.on('data', (chunk: Buffer) => {
    stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4000);
  });
  const lines = child.stdout ? createInterface({ input: child.stdout, crlfDelay: Infinity }) : null;
  lines?.on('line', (rawLine) => {
    if (emitError) return;
    const line = rawLine.trim();
    if (!line.startsWith('{')) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return;
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    const shaped = parsed as Record<string, unknown>;
    if (shaped.type === 'result' || shaped.event === 'result') sawResult = true;
    try {
      for (const event of translateAntigravityLine(shaped, pendingTools, streamState)) emit(event);
    } catch (error) {
      emitError = error;
    }
  });
  child.stdin?.end(invocation.stdin);

  try {
    const { code, spawnError } = await settled;
    if (emitError) throw emitError;
    if (spawnError) {
      fail(`Antigravity CLI could not start: ${spawnError.message}`);
    } else if (!sawResult) {
      fail(stderrTail.trim() || `Antigravity CLI exited with code ${code ?? 'unknown'}.`);
    }
  } finally {
    signal.removeEventListener('abort', onAbort);
    lines?.close();
    killProcessTree(child);
  }
}

export async function runAntigravityTurn(
  agyPath: string,
  request: AntigravityTurnRequest,
  mcpUrl: string,
  mcpToken: string,
  emit: (event: AntigravityTurnStreamEvent) => void,
  signal: AbortSignal,
  options: AntigravityTurnOptions = {},
): Promise<void> {
  if (signal.aborted) return;
  const builder = options.command ?? antigravityCommand;
  let release: () => Promise<void>;
  try {
    release = await acquireEditorMcp(
      { agyPath, mcpUrl, mcpToken, approvalMode: request.approvalMode, command: builder },
      signal,
    );
  } catch (error) {
    if (signal.aborted) return;
    emit({ type: 'error', message: `Antigravity could not register the editor tools: ${errorText(error)}` });
    emit({ type: 'done' });
    return;
  }
  try {
    const scratchDir = await mkdtemp(join(tmpdir(), 'openchatcut-agy-'));
    try {
      await streamAgyTurn(agyPath, request, scratchDir, emit, signal, builder);
    } finally {
      await rm(scratchDir, { recursive: true, force: true }).catch(() => {});
    }
  } finally {
    await release();
  }
}
