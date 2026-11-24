// One-shot, tool-less text completion through the Google Antigravity CLI (agy),
// billed to the user's Gemini subscription instead of an API key. Used by the
// editor's `generateAgentText` fallback (translation, highlights, shorts, …).
//
// Hardening (same pieces as turn-runner.ts):
//   - the prompt travels on stdin (one stream-json message), never on argv;
//   - allow-listed child environment, empty scratch dir as cwd, `--sandbox`;
//   - NO `--dangerously-skip-permissions`: a per-session `--settings` file
//     switches agy to `strict` tool permission and denies file, command, URL
//     and MCP tools, so the model can only answer with text;
//   - the editor MCP is never registered for this run; while it is idle the
//     run holds an isolated lease so a chat turn cannot register it meanwhile;
//   - timeout + abort kill the whole process tree; runs share a small slot.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { assertRunBackendRiskAcknowledged } from '../agent-runs/subscription-run-policy.ts';
import { antigravityCommand } from './command.ts';
import { childEnvironment, killProcessTree } from './child-env.ts';
import { inspectAntigravityInstallation, MINIMUM_ANTIGRAVITY_VERSION } from './installation.ts';
import { editorMcpLeaseBusy, withIsolatedAgy, type AntigravityCommandBuilder } from './mcp-lease.ts';
import { collectAntigravityTextLine, createAntigravityTextTranscript, antigravityTextResult } from './text-output.ts';

export const TEXT_TIMEOUT_MIN_MS = 10_000;
export const TEXT_TIMEOUT_MAX_MS = 600_000;
export const TEXT_TIMEOUT_DEFAULT_MS = 120_000;
export const MAX_CONCURRENT_TEXT_RUNS = 2;
const KILL_GRACE_MS = 5_000;

export type AntigravityTextErrorCode =
  | 'risk_not_acknowledged' | 'cli_missing' | 'cli_unsupported' | 'not_logged_in'
  | 'timeout' | 'cancelled' | 'cli_failed' | 'empty_response';

const STATUS_BY_CODE: Record<AntigravityTextErrorCode, number> = {
  risk_not_acknowledged: 403,
  cli_missing: 503,
  cli_unsupported: 503,
  not_logged_in: 401,
  timeout: 504,
  cancelled: 499,
  cli_failed: 502,
  empty_response: 502,
};

export class AntigravityTextError extends Error {
  readonly code: AntigravityTextErrorCode;
  readonly status: number;
  constructor(code: AntigravityTextErrorCode, message: string) {
    super(message);
    this.name = 'AntigravityTextError';
    this.code = code;
    this.status = STATUS_BY_CODE[code];
  }
}

export interface AntigravityTextRequest {
  readonly system: string;
  readonly prompt: string;
  readonly model?: string;
  readonly reasoningEffort?: string;
  readonly timeoutMs: number;
}

export interface AntigravityTextOptions {
  /** Test seams; production resolves the real installation and spawns agy directly. */
  readonly resolveCli?: () => Promise<string | null>;
  readonly command?: AntigravityCommandBuilder;
}

export const TEXT_RUNTIME_RULES = [
  'You are a one-shot text-generation step inside the OpenChatCut video editor.',
  'Answer with text only: do not call any tool, do not read or write files, do not run commands,',
  'do not browse and do not ask questions. Follow the instructions exactly and output only the requested result.',
].join(' ');

/** Session-only agy settings (`--settings <file>`): no auto-approval, every side-effecting tool denied. */
export const TEXT_SESSION_SETTINGS = {
  toolPermission: 'strict',
  allowNonWorkspaceAccess: false,
  permissions: {
    deny: ['write_file(*)', 'read_file(*)', 'command(*)', 'mcp(*)', 'read_url(*)', 'execute_url(*)'],
  },
} as const;

export function clampTextTimeout(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return TEXT_TIMEOUT_DEFAULT_MS;
  return Math.min(TEXT_TIMEOUT_MAX_MS, Math.max(TEXT_TIMEOUT_MIN_MS, Math.round(value)));
}

export function antigravityTextPrompt(request: Pick<AntigravityTextRequest, 'system' | 'prompt'>): string {
  const system = request.system.trim();
  return system
    ? `${TEXT_RUNTIME_RULES}\n\nInstructions:\n${system}\n\nInput:\n${request.prompt}`
    : `${TEXT_RUNTIME_RULES}\n\nInput:\n${request.prompt}`;
}

export interface AntigravityTextInvocation {
  readonly args: string[];
  readonly stdin: string;
}

export function antigravityTextInvocation(request: AntigravityTextRequest, settingsPath: string): AntigravityTextInvocation {
  const args = [
    // Print mode with an empty argv prompt: the real prompt is read from stdin.
    '--print', '',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--sandbox',
    '--disable-slash-commands',
    '--settings', settingsPath,
    '--print-timeout', `${Math.ceil(request.timeoutMs / 1000)}s`,
  ];
  if (request.model) args.push('--model', request.model);
  if (request.reasoningEffort) args.push('--effort', request.reasoningEffort);
  const stdin = `${JSON.stringify({ event: 'user', message: { role: 'user', content: antigravityTextPrompt(request) } })}\n`;
  return { args, stdin };
}

// ── concurrency slot ────────────────────────────────────────────────────────

let running = 0;
const slotWaiters: Array<() => void> = [];

async function withTextSlot<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  if (running >= MAX_CONCURRENT_TEXT_RUNS) {
    await new Promise<void>((resolve, reject) => {
      const grant = () => { signal.removeEventListener('abort', onAbort); resolve(); };
      const onAbort = () => {
        const index = slotWaiters.indexOf(grant);
        if (index >= 0) slotWaiters.splice(index, 1);
        reject(new AntigravityTextError('cancelled', 'Text generation was cancelled.'));
      };
      signal.addEventListener('abort', onAbort, { once: true });
      slotWaiters.push(grant);
    });
  }
  running += 1;
  try {
    return await work();
  } finally {
    running -= 1;
    slotWaiters.shift()?.();
  }
}

/**
 * Keep the editor MCP out of agy's global config for the run. When a chat
 * turn already holds it (typically the very turn whose tool asked for this
 * text), waiting would deadlock that turn, so the run proceeds at once and
 * relies on the `mcp(*)` deny rule in TEXT_SESSION_SETTINGS instead.
 */
function withoutEditorMcp<T>(work: () => Promise<T>, signal: AbortSignal): Promise<T> {
  if (editorMcpLeaseBusy()) return work();
  return withIsolatedAgy(work, signal);
}

// ── process ─────────────────────────────────────────────────────────────────

const AUTH_FAILURE = /not (?:logged|signed) in|unauthenticated|unauthori[sz]ed|authentication expired|log back in|oauth/i;
const NOT_LOGGED_IN_MESSAGE = 'Not authenticated. Run `agy` in a terminal to authenticate.';

function failure(detail: string, fallback: string): AntigravityTextError {
  const message = detail.trim().slice(0, 1000) || fallback;
  return AUTH_FAILURE.test(message)
    ? new AntigravityTextError('not_logged_in', `${NOT_LOGGED_IN_MESSAGE} (${message.slice(0, 300)})`)
    : new AntigravityTextError('cli_failed', message);
}

async function spawnAgyText(
  agyPath: string, request: AntigravityTextRequest, scratchDir: string, signal: AbortSignal, builder: AntigravityCommandBuilder,
): Promise<string> {
  const workDir = join(scratchDir, 'work');
  const settingsPath = join(scratchDir, 'settings.json');
  await mkdir(workDir);
  await writeFile(settingsPath, JSON.stringify(TEXT_SESSION_SETTINGS));
  const invocation = antigravityTextInvocation(request, settingsPath);
  const command = builder(agyPath, invocation.args);
  let child: ChildProcess;
  try {
    child = spawn(command.executable, [...command.args], {
      cwd: workDir,
      env: childEnvironment(),
      windowsHide: true,
      windowsVerbatimArguments: command.windowsVerbatimArguments,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (error) {
    throw new AntigravityTextError('cli_failed', `Antigravity CLI could not start: ${error instanceof Error ? error.message : String(error)}`);
  }
  // Listeners before any I/O: an unhandled spawn 'error' would crash the server.
  const settled = new Promise<{ code: number | null; spawnError?: NodeJS.ErrnoException }>((resolve) => {
    child.once('error', (error: NodeJS.ErrnoException) => resolve({ code: null, spawnError: error }));
    child.once('close', (code) => resolve({ code }));
  });
  let killedFor: 'timeout' | 'cancelled' | null = null;
  const kill = (reason: 'timeout' | 'cancelled') => { killedFor ??= reason; killProcessTree(child); };
  const timer = setTimeout(() => kill('timeout'), request.timeoutMs + KILL_GRACE_MS);
  const onAbort = () => kill('cancelled');
  signal.addEventListener('abort', onAbort, { once: true });
  if (signal.aborted) onAbort();

  const transcript = createAntigravityTextTranscript();
  let stderrTail = '';
  child.stdin?.on('error', () => { /* agy may exit before reading stdin (EPIPE) */ });
  child.stderr?.on('data', (chunk: Buffer) => { stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4000); });
  const lines = child.stdout ? createInterface({ input: child.stdout, crlfDelay: Infinity }) : null;
  lines?.on('line', (line) => collectAntigravityTextLine(transcript, line));
  child.stdin?.end(invocation.stdin);

  try {
    const { code, spawnError } = await settled;
    if (spawnError) {
      throw new AntigravityTextError(
        spawnError.code === 'ENOENT' ? 'cli_missing' : 'cli_failed',
        `Antigravity CLI could not start: ${spawnError.message}`,
      );
    }
    if (killedFor === 'cancelled') throw new AntigravityTextError('cancelled', 'Text generation was cancelled.');
    if (killedFor === 'timeout') {
      throw new AntigravityTextError('timeout', `Antigravity did not answer within ${Math.round(request.timeoutMs / 1000)} seconds.`);
    }
    const result = antigravityTextResult(transcript);
    if (result.error) throw failure(result.error, 'Antigravity text generation failed.');
    if (!transcript.sawResult && !result.text) {
      throw failure(stderrTail, `Antigravity CLI exited with code ${code ?? 'unknown'}.`);
    }
    if (!result.text) {
      throw new AntigravityTextError('empty_response', stderrTail.trim().slice(0, 1000) || 'Antigravity returned an empty response.');
    }
    return result.text;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', onAbort);
    lines?.close();
    killProcessTree(child);
  }
}

async function defaultResolveCli(): Promise<string | null> {
  const installation = await inspectAntigravityInstallation();
  if (installation.installed && !installation.supported) {
    throw new AntigravityTextError('cli_unsupported', `Google Antigravity CLI ${MINIMUM_ANTIGRAVITY_VERSION} or newer is required. Update agy and try again.`);
  }
  return installation.path;
}

/** Run one tool-less completion through agy and return its text. Throws AntigravityTextError. */
export async function generateAntigravityText(
  request: AntigravityTextRequest,
  signal: AbortSignal,
  options: AntigravityTextOptions = {},
): Promise<string> {
  try {
    assertRunBackendRiskAcknowledged('antigravity');
  } catch (error) {
    throw new AntigravityTextError('risk_not_acknowledged', error instanceof Error ? error.message : String(error));
  }
  if (signal.aborted) throw new AntigravityTextError('cancelled', 'Text generation was cancelled.');
  const agyPath = await (options.resolveCli ?? defaultResolveCli)();
  if (!agyPath) throw new AntigravityTextError('cli_missing', 'Antigravity CLI (agy) is not installed.');
  const builder = options.command ?? antigravityCommand;
  return withTextSlot(() => withoutEditorMcp(async () => {
    if (signal.aborted) throw new AntigravityTextError('cancelled', 'Text generation was cancelled.');
    const scratchDir = await mkdtemp(join(tmpdir(), 'openchatcut-agy-text-'));
    try {
      return await spawnAgyText(agyPath, request, scratchDir, signal, builder);
    } finally {
      // Windows may hold agy's cwd handle for a moment after exit (EBUSY/EPERM).
      await rm(scratchDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
    }
  }, signal).catch((error: unknown) => {
    if (error instanceof AntigravityTextError) throw error;
    if (signal.aborted) throw new AntigravityTextError('cancelled', 'Text generation was cancelled.');
    throw new AntigravityTextError('cli_failed', error instanceof Error ? error.message : String(error));
  }), signal);
}
