// runAntigravityTurn against a fake agy (a Node script launched through the
// `command` seam): prompt over stdin instead of argv (C1), spawn failures as
// events rather than crashes (C2), the refcounted global MCP registration and
// its isolation from agy image runs (H2/M1), and process-tree kill on abort.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AntigravityTurnRequest, AntigravityTurnStreamEvent } from '../../shared/antigravity-agent.ts';
import type { AntigravityCommand } from './command.ts';
import {
  acquireEditorMcp, antigravityMcpLeaseStateForTest, removeStaleAntigravityMcp, withIsolatedAgy,
} from './mcp-lease.ts';
import { antigravityFullPrompt, runAntigravityTurn } from './turn-runner.ts';
import { createAntigravityStreamState, translateAntigravityLine, type PendingToolUse } from './stream-translate.ts';

const uncaught: unknown[] = [];
process.on('uncaughtException', (error) => { uncaught.push(error); });
process.on('unhandledRejection', (error) => { uncaught.push(error); });

const FAKE_AGY = String.raw`
import { appendFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
if (args[0] === 'mcp') {
  appendFileSync(join(dir, 'calls.log'), 'mcp ' + args[1] + ' ' + (args.find((a) => a.startsWith('x-openchatcut-approval-mode'))?.split(': ')[1] ?? '-') + ' ' + Date.now() + '\n');
  await sleep(40);
  process.exit(0);
}
let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;
const message = JSON.parse(input.split('\n')[0]);
const content = message.message.content;
writeFileSync(join(dir, 'turn-' + process.pid + '.json'), JSON.stringify({ args, input }));
appendFileSync(join(dir, 'calls.log'), 'turn-start ' + Date.now() + '\n');
const out = (line) => process.stdout.write(JSON.stringify(line) + '\n');
out({ event: 'init', conversation_id: 'conv-fake' });
if (content.includes('HANG')) {
  const grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  writeFileSync(join(dir, 'hang-pids.json'), JSON.stringify({ child: process.pid, grandchild: grandchild.pid }));
  setInterval(() => {}, 1000);
} else {
  out({ event: 'step_update', step_update: { conversation_id: 'conv-fake', step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'Working' } });
  out({ event: 'step_update', step_update: { conversation_id: 'conv-fake', step_index: 2, state: 'ACTIVE', step_type: 'tool', tool_name: 'list_dir', tool_info: { name: 'list_dir', parameters: { Path: '.' } } } });
  out({ event: 'step_update', step_update: { conversation_id: 'conv-fake', step_index: 2, state: 'DONE', step_type: 'tool', tool_name: 'list_dir', tool_info: { name: 'list_dir', parameters: { Path: '.' }, output: '0 entries' } } });
  await sleep(200);
  out({ event: 'step_update', step_update: { conversation_id: 'conv-fake', step_index: 3, state: 'DONE', step_type: 'agent_response', text_delta: 'Done.', usage: { input_tokens: 4321, output_tokens: 12 } } });
  appendFileSync(join(dir, 'calls.log'), 'turn-end ' + Date.now() + '\n');
  out({ event: 'result', result: { conversation_id: 'conv-fake', status: 'SUCCESS', response: 'WorkingDone.', usage: { input_tokens: 9999 } } });
}
`;

const dir = await mkdtemp(join(tmpdir(), 'agy-turn-runner-verify-'));
const fakeScript = join(dir, 'fake-agy.mjs');
await writeFile(fakeScript, FAKE_AGY);
const missingExe = join(dir, 'does-not-exist', 'agy.exe');
const seenTurnArgs: string[][] = [];

/** Every agy call runs the fake through Node; `turnExecutable` overrides only the turn spawn. */
function fakeCommand(turnExecutable?: string) {
  return (_agyPath: string, args: readonly string[]): AntigravityCommand => {
    if (args[0] !== 'mcp') seenTurnArgs.push([...args]);
    if (turnExecutable && args[0] !== 'mcp') return { executable: turnExecutable, args: [...args] };
    return { executable: process.execPath, args: [fakeScript, ...args] };
  };
}

async function calls(): Promise<string[]> {
  const path = join(dir, 'calls.log');
  return existsSync(path) ? (await readFile(path, 'utf8')).trim().split('\n').filter(Boolean) : [];
}

async function resetCalls(): Promise<void> {
  await rm(join(dir, 'calls.log'), { force: true });
}

function request(prompt: string, extra: Partial<AntigravityTurnRequest> = {}): AntigravityTurnRequest {
  return { requestId: 'req-1', system: 'System prompt', prompt, projectId: 'project-1', ...extra };
}

async function turn(
  req: AntigravityTurnRequest,
  command = fakeCommand(),
  signal: AbortSignal = new AbortController().signal,
): Promise<AntigravityTurnStreamEvent[]> {
  const events: AntigravityTurnStreamEvent[] = [];
  await runAntigravityTurn('C:\\fake\\agy.exe', req, 'http://127.0.0.1:5299/api/external-mcp/mcp', 'tok-secret',
    (event) => { events.push(event); }, signal, { command });
  return events;
}

function isAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs: number, label: string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

try {
  // ── 1. C1: a 200 KB prompt never touches argv; stdin carries all of it ─────
  const bigHistory = `history:${'x'.repeat(200 * 1024)}:end`;
  const bigRequest = request(bigHistory, { model: 'gemini-3-flash', reasoningEffort: 'high', conversationId: 'conv-prev' });
  const events = await turn(bigRequest);
  const turnArgs = seenTurnArgs.at(-1)!;
  assert.ok(turnArgs.join(' ').length < 8192, `argv stays small (${turnArgs.join(' ').length} chars)`);
  assert.ok(!turnArgs.some((arg) => arg.includes('xxxxxxxxxx')), 'no prompt text on argv');
  for (const [flag, value] of [['--input-format', 'stream-json'], ['--output-format', 'stream-json'],
    ['--model', 'gemini-3-flash'], ['--effort', 'high'], ['--conversation', 'conv-prev']]) {
    assert.equal(turnArgs[turnArgs.indexOf(flag!) + 1], value, `${flag} ${value}`);
  }
  const recorded = (await readdir(dir)).find((name) => name.startsWith('turn-') && name.endsWith('.json'))!;
  const { input } = JSON.parse(await readFile(join(dir, recorded), 'utf8')) as { input: string };
  const message = JSON.parse(input.trim()) as { event: string; message: { content: string } };
  assert.equal(message.event, 'user', 'agy stream-json input message shape');
  assert.equal(message.message.content, antigravityFullPrompt(bigRequest), 'stdin carries the full prompt');
  assert.ok(message.message.content.endsWith(bigHistory));
  assert.ok(events.some((e) => e.type === 'session' && e.conversationId === 'conv-fake'));
  assert.equal(events.filter((e) => e.type === 'text-delta').map((e) => (e as { delta: string }).delta).join(''),
    'Working\n\nDone.', 'text from separate response steps is separated');
  assert.ok(events.some((e) => e.type === 'tool-end' && e.name === 'list_dir' && e.success === true));
  const usage = events.find((e) => e.type === 'context-usage') as { inputTokens: number } | undefined;
  assert.equal(usage?.inputTokens, 4321, 'context usage is the last request, not the turn total');
  assert.equal(events.at(-1)?.type, 'done');
  assert.ok(!events.some((e) => e.type === 'error'), JSON.stringify(events.filter((e) => e.type === 'error')));

  // ── 2. C2: spawn failure becomes an error event, never an uncaught exception
  await resetCalls();
  const spawnFailure = await turn(request('hello'), fakeCommand(missingExe));
  const spawnError = spawnFailure.find((e) => e.type === 'error') as { message: string } | undefined;
  assert.match(spawnError?.message ?? '', /could not start/i);
  assert.equal(spawnFailure.at(-1)?.type, 'done');
  assert.deepEqual((await calls()).map((line) => line.split(' ').slice(0, 2).join(' ')), ['mcp add', 'mcp remove'],
    'the MCP registration is still removed after a spawn failure');

  // A missing agy for every call (MCP registration included) is also just an event.
  const allMissing = await turn(request('hello'), () => ({ executable: missingExe, args: [] }));
  assert.ok(allMissing.some((e) => e.type === 'error'), 'missing CLI reported as an error event');
  assert.equal(allMissing.at(-1)?.type, 'done');
  assert.deepEqual(antigravityMcpLeaseStateForTest(), { activeKey: null, activeCount: 0, waiting: 0 });

  // ── 3. H2: two overlapping turns → exactly one add and one remove ──────────
  await resetCalls();
  const [first, second] = await Promise.all([turn(request('one')), turn(request('two'))]);
  assert.equal(first.at(-1)?.type, 'done');
  assert.equal(second.at(-1)?.type, 'done');
  const overlap = await calls();
  const kinds = overlap.map((line) => line.split(' ').slice(0, 2).join(' '));
  assert.equal(kinds.filter((kind) => kind === 'mcp add').length, 1, overlap.join('\n'));
  assert.equal(kinds.filter((kind) => kind === 'mcp remove').length, 1, overlap.join('\n'));
  assert.equal(kinds[0], 'mcp add', 'registered before either turn starts');
  assert.equal(kinds.at(-1), 'mcp remove', 'removed only after both turns end');

  // Different approval modes never share one registration (the header differs).
  await resetCalls();
  await Promise.all([turn(request('a', { approvalMode: 'auto' })), turn(request('m', { approvalMode: 'manual' }))]);
  const modes = (await calls()).map((line) => line.split(' ').slice(0, 3).join(' '));
  assert.deepEqual(modes.filter((line) => line.startsWith('mcp')), [
    'mcp add auto',
    'mcp remove -',
    'mcp add manual',
    'mcp remove -',
  ], 'a turn with another approval mode waits for the first registration to be removed');

  // ── 4. M1: isolated (image) agy runs never overlap a registered editor MCP ─
  await resetCalls();
  const release = await acquireEditorMcp({
    agyPath: 'C:\\fake\\agy.exe', mcpUrl: 'http://127.0.0.1:5299/api/external-mcp/mcp', mcpToken: 'tok', command: fakeCommand(),
  });
  let isolatedRan = false;
  const isolated = withIsolatedAgy(async () => {
    isolatedRan = true;
    const log = await calls();
    assert.equal(log.at(-1)?.split(' ')[1], 'remove', 'image run starts only after the editor MCP is removed');
  });
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(isolatedRan, false, 'image run waits while a chat turn holds the editor MCP');
  await release();
  await isolated;
  assert.equal(isolatedRan, true);

  // A turn aborted while queued behind an image run never registers or spawns.
  await resetCalls();
  const gate = Promise.withResolvers<void>();
  const imageRun = withIsolatedAgy(() => gate.promise);
  const queued = new AbortController();
  const queuedTurn = turn(request('queued'), fakeCommand(), queued.signal);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(antigravityMcpLeaseStateForTest().waiting, 1);
  queued.abort();
  assert.deepEqual(await queuedTurn, [], 'aborted while waiting: no events, no spawn');
  gate.resolve();
  await imageRun;
  assert.deepEqual(await calls(), [], 'no MCP add for the aborted turn');

  // Startup cleanup removes a stale entry through the same mutex.
  await removeStaleAntigravityMcp('C:\\fake\\agy.exe', fakeCommand());
  assert.deepEqual((await calls()).map((line) => line.split(' ').slice(0, 2).join(' ')), ['mcp remove']);

  // ── 5. Abort kills agy and its descendants ─────────────────────────────────
  await resetCalls();
  const controller = new AbortController();
  const hung = turn(request('HANG please'), fakeCommand(), controller.signal);
  const pidFile = join(dir, 'hang-pids.json');
  await waitFor(() => existsSync(pidFile), 10_000, 'fake agy to start');
  const pids = JSON.parse(await readFile(pidFile, 'utf8')) as { child: number; grandchild: number };
  assert.ok(isAlive(pids.child) && isAlive(pids.grandchild));
  controller.abort();
  const aborted = await hung;
  assert.ok(!aborted.some((e) => e.type === 'error'), 'a user abort is not reported as an error');
  await waitFor(() => !isAlive(pids.child), 5_000, 'agy to exit');
  if (process.platform === 'win32') await waitFor(() => !isAlive(pids.grandchild), 5_000, 'agy subprocess to exit');
  else process.kill(pids.grandchild);
  assert.deepEqual((await calls()).filter((line) => line.startsWith('mcp')).map((line) => line.split(' ')[1]),
    ['add', 'remove'], 'MCP removed after an aborted turn');

  // ── 6. Live agy 1.5 stream shape (from a recorded probe) ───────────────────
  const pending = new Map<string, PendingToolUse>();
  const state = createAntigravityStreamState();
  const live = [
    { event: 'init', conversation_id: 'd1d0' },
    { event: 'step_update', step_update: { conversation_id: 'd1d0', step_index: 0, state: 'DONE', step_type: 'user_input' } },
    { event: 'step_update', step_update: { conversation_id: 'd1d0', step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'PONG' } },
    { event: 'step_update', step_update: { conversation_id: 'd1d0', step_index: 1, state: 'DONE', step_type: 'agent_response', text_delta: '\n', usage: { input_tokens: 8044, output_tokens: 32 } } },
    { event: 'step_update', step_update: { conversation_id: 'sub-1', step_index: 0, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'subagent chatter' } },
    { event: 'result', result: { conversation_id: 'd1d0', status: 'SUCCESS', response: 'PONG\n' } },
  ].flatMap((line) => translateAntigravityLine(line, pending, state));
  assert.deepEqual(live.filter((e) => e.type === 'text-delta').map((e) => (e as { delta: string }).delta), ['PONG', '\n'],
    'only the main conversation\'s text is shown');
  assert.deepEqual(live.at(-1), { type: 'done' });
  const failed = translateAntigravityLine({ event: 'result', result: { status: 'ERROR', error: 'stream input message is missing the "event" field' } },
    new Map(), createAntigravityStreamState());
  assert.deepEqual(failed.map((e) => e.type), ['error', 'done']);
  assert.match((failed[0] as { message: string }).message, /missing the "event" field/);

  assert.deepEqual(uncaught, [], 'no uncaught exception or unhandled rejection');
} finally {
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
}

console.log('turn-runner.verify: stdin prompt, spawn-failure events, refcounted MCP lease, isolation, tree kill OK');
