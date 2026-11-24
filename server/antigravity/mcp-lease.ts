// agy keeps MCP servers in one global, per-user config, so the editor MCP
// entry (`openchatcut`, carrying the external MCP bearer token) is shared by
// every agy process on the machine. This module owns that entry:
//   - every `agy mcp add/remove` runs through one process-wide mutex;
//   - chat turns hold a refcounted "editor" lease: add on 0→1, remove on 1→0,
//     so overlapping turns never delete each other's tools;
//   - turns whose MCP config differs (URL or approval-mode header) never share
//     a registration — the later one waits until the earlier ones drain;
//   - "isolated" leases (agy image runs) are granted only while the editor MCP
//     is NOT registered, so an image prompt can never reach the editor tools;
//   - a startup cleanup removes an entry left behind by a crashed server.
// Waiters are served FIFO, so neither side can starve the other.
import { execFile } from 'node:child_process';
import { antigravityCommand, type AntigravityCommand } from './command.ts';
import { childEnvironment } from './child-env.ts';

export const MCP_SERVER_NAME = 'openchatcut';
const CONFIG_TIMEOUT_MS = 10_000;
const ISOLATED_KEY = 'isolated';

export type AntigravityCommandBuilder = (agyPath: string, args: readonly string[]) => AntigravityCommand;

export interface EditorMcpConfig {
  readonly agyPath: string;
  readonly mcpUrl: string;
  readonly mcpToken: string;
  readonly approvalMode?: 'manual' | 'auto';
  readonly command?: AntigravityCommandBuilder;
}

export function editorMcpAddArgs(mcpUrl: string, mcpToken: string, approvalMode?: 'manual' | 'auto'): string[] {
  // Syntax: agy mcp add [flags] <name> <commandOrUrl> — flags must come before <name>.
  const args = [
    'mcp', 'add',
    '--type', 'http',
    '--header', `Authorization: Bearer ${mcpToken}`,
    '--header', 'x-openchatcut-mcp-client: antigravity-builtin',
  ];
  if (approvalMode) args.push('--header', `x-openchatcut-approval-mode: ${approvalMode}`);
  args.push(MCP_SERVER_NAME, mcpUrl);
  return args;
}

function runAgyConfig(agyPath: string, args: readonly string[], builder: AntigravityCommandBuilder): Promise<void> {
  const command = builder(agyPath, args);
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  try {
    execFile(command.executable, [...command.args], {
      env: childEnvironment(),
      timeout: CONFIG_TIMEOUT_MS,
      windowsHide: true,
      windowsVerbatimArguments: command.windowsVerbatimArguments,
    }, (error) => {
      if (error) reject(new Error(`agy ${args.slice(0, 2).join(' ')} failed: ${error.message.replace(/Bearer \S+/g, 'Bearer ***')}`));
      else resolve();
    });
  } catch (error) {
    reject(error instanceof Error ? error : new Error(String(error)));
  }
  return promise;
}

let configChain: Promise<unknown> = Promise.resolve();
/** Process-wide mutex for every mutation of agy's global MCP config. */
function serialized<T>(work: () => Promise<T>): Promise<T> {
  const next = configChain.catch(() => undefined).then(work);
  configChain = next.catch(() => undefined);
  return next;
}

interface Waiter {
  readonly key: string;
  readonly grant: () => void;
}

let activeKey: string | null = null;
let activeCount = 0;
let draining = false;
let registration: Promise<void> | null = null;
const waiters: Waiter[] = [];

function canGrant(key: string): boolean {
  return !draining && (activeCount === 0 || activeKey === key);
}

function take(key: string): void {
  activeKey = key;
  activeCount += 1;
}

function pump(): void {
  while (waiters.length > 0 && canGrant(waiters[0]!.key)) {
    const waiter = waiters.shift()!;
    take(waiter.key);
    waiter.grant();
  }
}

function abortError(signal: AbortSignal): Error {
  return signal.reason instanceof Error ? signal.reason : new Error('Antigravity request was aborted.');
}

async function acquire(key: string, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw abortError(signal);
  if (waiters.length === 0 && canGrant(key)) {
    take(key);
    return;
  }
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const waiter: Waiter = {
    key,
    grant: () => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    },
  };
  const onAbort = () => {
    const index = waiters.indexOf(waiter);
    if (index < 0) return;
    waiters.splice(index, 1);
    reject(abortError(signal!));
    pump();
  };
  signal?.addEventListener('abort', onAbort, { once: true });
  waiters.push(waiter);
  return promise;
}

async function releaseShared(teardown?: () => Promise<void>): Promise<void> {
  activeCount -= 1;
  if (activeCount > 0) return;
  if (teardown) {
    draining = true;
    try {
      await teardown();
    } finally {
      draining = false;
    }
  }
  activeKey = null;
  pump();
}

/**
 * Register the editor MCP for one agy chat turn. Overlapping turns with the
 * same config share a single registration; the returned release removes it
 * once the last holder is done. Throws when the abort signal fires while the
 * turn is still waiting, or when `agy mcp add` fails.
 */
export async function acquireEditorMcp(config: EditorMcpConfig, signal?: AbortSignal): Promise<() => Promise<void>> {
  const builder = config.command ?? antigravityCommand;
  const key = `editor\n${config.mcpUrl}\n${config.approvalMode ?? ''}`;
  await acquire(key, signal);
  const teardown = () => serialized(() => runAgyConfig(config.agyPath, ['mcp', 'remove', MCP_SERVER_NAME], builder))
    .catch(() => undefined)
    .finally(() => { registration = null; });
  registration ??= serialized(() => runAgyConfig(
    config.agyPath,
    editorMcpAddArgs(config.mcpUrl, config.mcpToken, config.approvalMode),
    builder,
  ));
  try {
    await registration;
  } catch (error) {
    await releaseShared(teardown);
    throw error;
  }
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    await releaseShared(teardown);
  };
}

/**
 * Run work while the editor MCP is guaranteed absent from agy's config (agy
 * image runs). Isolated holders may overlap each other but never a chat turn.
 */
export async function withIsolatedAgy<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  await acquire(ISOLATED_KEY, signal);
  try {
    return await work();
  } finally {
    await releaseShared();
  }
}

/**
 * Whether a chat turn holds (or is queued for) the editor MCP registration.
 * One-shot text runs check this instead of waiting for an isolated lease: the
 * turn holding the lease may itself be waiting on that text.
 */
export function editorMcpLeaseBusy(): boolean {
  // A draining registration is being removed: waiting for it cannot deadlock.
  return (activeKey !== null && activeKey !== ISOLATED_KEY && !draining)
    || waiters.some((waiter) => waiter.key !== ISOLATED_KEY);
}

/** Idempotent startup cleanup of an `openchatcut` entry left by a crashed server. */
export async function removeStaleAntigravityMcp(
  agyPath: string,
  command: AntigravityCommandBuilder = antigravityCommand,
): Promise<void> {
  await acquire(ISOLATED_KEY);
  try {
    await serialized(() => runAgyConfig(agyPath, ['mcp', 'remove', MCP_SERVER_NAME], command)).catch(() => undefined);
  } finally {
    await releaseShared();
  }
}

/** Test seam: current lease state. */
export function antigravityMcpLeaseStateForTest(): { activeKey: string | null; activeCount: number; waiting: number } {
  return { activeKey, activeCount, waiting: waiters.length };
}
