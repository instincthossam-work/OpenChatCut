// generateAntigravityText / POST /api/antigravity/generate-text against a fake
// agy (a Node script launched through the `command` seam): prompt over stdin
// (argv stays small), the risk gate blocks before any spawn, spawn failures
// become JSON error responses instead of crashes, no permission-skip flag and
// no editor MCP registration, output parsing, abort tree-kill, MCP lease use.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AntigravityCommand } from './command.ts';
import { acquireEditorMcp, antigravityMcpLeaseStateForTest } from './mcp-lease.ts';
import {
  AntigravityTextError, TEXT_SESSION_SETTINGS, antigravityTextPrompt, generateAntigravityText,
  type AntigravityTextOptions, type AntigravityTextRequest,
} from './text-runner.ts';
import { parseAntigravityTextOutput } from './text-output.ts';
import { handleAntigravityTextRequest, parseAntigravityTextRequest } from './text-route.ts';
import { seedKeystore } from '../keystore.ts';

const uncaught: unknown[] = [];
process.on('uncaughtException', (error) => { uncaught.push(error); });
process.on('unhandledRejection', (error) => { uncaught.push(error); });
delete process.env.ANTIGRAVITY_RISK_ACK;

const FAKE_AGY = String.raw`
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
appendFileSync(join(dir, 'calls.log'), args[0] + '\n');
if (args[0] === 'mcp') process.exit(0);
let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;
const content = JSON.parse(input.split('\n')[0]).message.content;
const settingsPath = args[args.indexOf('--settings') + 1];
writeFileSync(join(dir, 'run-' + process.pid + '.json'), JSON.stringify({ args, input, cwd: process.cwd(), settings: readFileSync(settingsPath, 'utf8') }));
const out = (line) => process.stdout.write(JSON.stringify(line) + '\n');
out({ event: 'init', conversation_id: 'conv-text' });
if (content.includes('HANG')) {
  const grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  writeFileSync(join(dir, 'hang-pids.json'), JSON.stringify({ child: process.pid, grandchild: grandchild.pid }));
  setInterval(() => {}, 1000);
} else if (content.includes('FAIL_STATUS')) {
  out({ event: 'result', result: { conversation_id: 'conv-text', status: 'ERROR', error: 'RESOURCE_EXHAUSTED: quota exceeded' } });
} else if (content.includes('EMPTY')) {
  process.stderr.write('a tool required the "command" permission that headless mode cannot prompt for, so it was auto-denied\n');
  out({ event: 'result', result: { conversation_id: 'conv-text', status: 'SUCCESS', response: '' } });
} else {
  if (content.includes('SLOW')) await sleep(400);
  out({ event: 'step_update', step_update: { conversation_id: 'conv-text', step_index: 1, state: 'ACTIVE', step_type: 'tool', tool_name: 'list_dir', tool_info: { name: 'list_dir' } } });
  out({ event: 'step_update', step_update: { conversation_id: 'conv-sub', step_index: 1, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'SUBAGENT' } });
  out({ event: 'step_update', step_update: { conversation_id: 'conv-text', step_index: 2, state: 'ACTIVE', step_type: 'agent_response', text_delta: 'Ahlan ' } });
  out({ event: 'step_update', step_update: { conversation_id: 'conv-text', step_index: 2, state: 'DONE', step_type: 'agent_response', text_delta: 'ya gama3a\n' } });
  out({ event: 'result', result: { conversation_id: 'conv-text', status: 'SUCCESS', response: 'Ahlan ya gama3a\n' } });
}
`;

const dir = await mkdtemp(join(tmpdir(), 'agy-text-runner-verify-'));
const fakeScript = join(dir, 'fake-agy.mjs');
await writeFile(fakeScript, FAKE_AGY);
const missingExe = join(dir, 'does-not-exist', 'agy.exe');
const seenArgs: string[][] = [];

function fakeCommand(executable?: string) {
  return (_agyPath: string, args: readonly string[]): AntigravityCommand => {
    seenArgs.push([...args]);
    return executable ? { executable, args: [...args] } : { executable: process.execPath, args: [fakeScript, ...args] };
  };
}

function options(command = fakeCommand()): AntigravityTextOptions {
  return { resolveCli: async () => 'C:\\fake\\agy.exe', command };
}

function request(prompt: string, extra: Partial<AntigravityTextRequest> = {}): AntigravityTextRequest {
  return { system: 'Translate to Egyptian Arabic.', prompt, timeoutMs: 30_000, ...extra };
}

async function runRecords(): Promise<Array<{ args: string[]; input: string; cwd: string; settings: string }>> {
  const names = (await readdir(dir)).filter((name) => name.startsWith('run-') && name.endsWith('.json'));
  return Promise.all(names.map(async (name) => JSON.parse(await readFile(join(dir, name), 'utf8'))));
}

function isAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function waitFor(check: () => boolean | Promise<boolean>, timeoutMs: number, label: string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

async function post(server: Server, body: unknown): Promise<{ status: number; json: Record<string, unknown> }> {
  const { port } = server.address() as AddressInfo;
  const response = await fetch(`http://127.0.0.1:${port}/api/antigravity/generate-text`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  return { status: response.status, json: await response.json() as Record<string, unknown> };
}

let routeOptions: AntigravityTextOptions = options();
const server = createServer((req, res) => { void handleAntigravityTextRequest(req, res, routeOptions); });
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

try {
  // ── 1. Risk gate: refused before the CLI is resolved or anything spawns ───
  let resolved = false;
  await assert.rejects(
    generateAntigravityText(request('hello'), new AbortController().signal, {
      resolveCli: async () => { resolved = true; return 'C:\\fake\\agy.exe'; },
      command: fakeCommand(),
    }),
    (error: unknown) => error instanceof AntigravityTextError && error.code === 'risk_not_acknowledged' && error.status === 403,
  );
  assert.equal(resolved, false, 'gate runs before CLI resolution');
  assert.equal(seenArgs.length, 0, 'nothing spawned without the acknowledgement');
  const gated = await post(server, { prompt: 'hello' });
  assert.equal(gated.status, 403);
  assert.equal(gated.json.code, 'risk_not_acknowledged');
  assert.equal(seenArgs.length, 0);
  seedKeystore({ ANTIGRAVITY_RISK_ACK: '1' });

  // ── 2. 200 KB prompt goes over stdin; argv stays small and tool-less ───────
  const big = `lines:${'x'.repeat(200 * 1024)}:end`;
  const bigRequest = request(big, { model: 'gemini-3-flash', reasoningEffort: 'high' });
  const text = await generateAntigravityText(bigRequest, new AbortController().signal, options());
  assert.equal(text, 'Ahlan ya gama3a', 'result response, trailing newline trimmed');
  const args = seenArgs.at(-1)!;
  assert.ok(args.join(' ').length < 8192, `argv stays small (${args.join(' ').length} chars)`);
  assert.ok(!args.some((arg) => arg.includes('xxxxxxxxxx')), 'no prompt text on argv');
  assert.ok(!args.includes('--dangerously-skip-permissions'), 'no permission-skip flag');
  for (const [flag, value] of [['--print', ''], ['--input-format', 'stream-json'], ['--output-format', 'stream-json'],
    ['--model', 'gemini-3-flash'], ['--effort', 'high'], ['--print-timeout', '30s']]) {
    assert.equal(args[args.indexOf(flag!) + 1], value, `${flag} ${value}`);
  }
  assert.ok(args.includes('--sandbox') && args.includes('--disable-slash-commands'));
  const [record] = await runRecords();
  const message = JSON.parse(record!.input.trim()) as { event: string; message: { content: string } };
  assert.equal(message.event, 'user');
  assert.equal(message.message.content, antigravityTextPrompt(bigRequest), 'stdin carries the full prompt');
  assert.ok(message.message.content.endsWith(big));
  assert.deepEqual(JSON.parse(record!.settings), TEXT_SESSION_SETTINGS, 'strict, deny-all-tools session settings');
  assert.ok(TEXT_SESSION_SETTINGS.permissions.deny.includes('mcp(*)'));
  assert.ok(record!.cwd.includes('openchatcut-agy-text-'), 'runs in a scratch dir');
  assert.ok(!existsSync(record!.cwd), 'scratch dir removed afterwards');
  const calls = (await readFile(join(dir, 'calls.log'), 'utf8')).trim().split('\n');
  assert.ok(!calls.includes('mcp'), 'the editor MCP is never registered');

  // ── 3. HTTP route: success, bad request, spawn failure as a JSON error ─────
  const ok = await post(server, { system: 'Translate.', prompt: 'Hello everyone', timeoutMs: 1 });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.text, 'Ahlan ya gama3a');
  assert.equal(seenArgs.at(-1)![seenArgs.at(-1)!.indexOf('--print-timeout') + 1], '10s', 'timeout clamped to the floor');
  const bad = await post(server, { prompt: '' });
  assert.equal(bad.status, 400);
  assert.equal(bad.json.code, 'bad_request');
  assert.throws(() => parseAntigravityTextRequest({ prompt: 'x', model: 'bad"model;rm' }), /model is invalid/);
  routeOptions = options(fakeCommand(missingExe));
  const missing = await post(server, { prompt: 'hello' });
  assert.equal(missing.status, 503, JSON.stringify(missing.json));
  assert.equal(missing.json.code, 'cli_missing');
  assert.match(String(missing.json.error), /could not start/);
  routeOptions = { resolveCli: async () => null, command: fakeCommand() };
  const notInstalled = await post(server, { prompt: 'hello' });
  assert.equal(notInstalled.status, 503);
  assert.equal(notInstalled.json.code, 'cli_missing');
  routeOptions = options();
  const failed = await post(server, { prompt: 'FAIL_STATUS' });
  assert.equal(failed.status, 502);
  assert.equal(failed.json.code, 'cli_failed');
  assert.match(String(failed.json.error), /quota exceeded/);
  const empty = await post(server, { prompt: 'EMPTY' });
  assert.equal(empty.status, 502);
  assert.equal(empty.json.code, 'empty_response');
  assert.match(String(empty.json.error), /auto-denied/, 'stderr notice explains the empty answer');

  // ── 4. Output parsing (stream-json, json, legacy shapes) ───────────────────
  const stream = [
    { event: 'init', conversation_id: 'c1' },
    { event: 'step_update', step_update: { conversation_id: 'c1', step_index: 1, step_type: 'agent_response', text_delta: 'Part one.' } },
    { event: 'step_update', step_update: { conversation_id: 'c1', step_index: 2, step_type: 'tool', tool_name: 'view_file' } },
    { event: 'step_update', step_update: { conversation_id: 'c2', step_index: 1, step_type: 'agent_response', text_delta: 'sub' } },
    { event: 'step_update', step_update: { conversation_id: 'c1', step_index: 3, step_type: 'agent_response', text_delta: 'Part two.' } },
  ].map((line) => JSON.stringify(line)).join('\n');
  assert.deepEqual(parseAntigravityTextOutput(`noise\n${stream}\n`), { text: 'Part one.\n\nPart two.', error: null },
    'streamed main-conversation text when no result line');
  assert.deepEqual(parseAntigravityTextOutput(`${stream}\n${JSON.stringify({ event: 'result', result: { status: 'SUCCESS', response: 'Final.\n' } })}`),
    { text: 'Final.', error: null }, 'result response wins');
  assert.deepEqual(parseAntigravityTextOutput(JSON.stringify({ conversation_id: 'c', status: 'SUCCESS', response: '["a","b"]' }, null, 2)),
    { text: '["a","b"]', error: null }, '--output-format json object (pretty printed)');
  assert.deepEqual(parseAntigravityTextOutput([
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'legacy' }] } }),
    JSON.stringify({ type: 'result', subtype: 'success', result: 'legacy result' }),
  ].join('\n')), { text: 'legacy result', error: null }, 'Claude-style result line');
  assert.equal(parseAntigravityTextOutput(JSON.stringify({ event: 'error', message: 'Authentication expired.' })).error,
    'Authentication expired.');
  assert.equal(parseAntigravityTextOutput(JSON.stringify({ type: 'result', is_error: true, result: 'boom' })).error, 'boom');

  // ── 5. Abort kills the agy process tree ────────────────────────────────────
  const controller = new AbortController();
  const hung = generateAntigravityText(request('HANG'), controller.signal, options());
  const pidsPath = join(dir, 'hang-pids.json');
  await waitFor(() => existsSync(pidsPath), 10_000, 'fake agy to start');
  const pids = JSON.parse(await readFile(pidsPath, 'utf8')) as { child: number; grandchild: number };
  controller.abort();
  await assert.rejects(hung, (error: unknown) => error instanceof AntigravityTextError && error.code === 'cancelled');
  await waitFor(() => !isAlive(pids.child) && !isAlive(pids.grandchild), 10_000, 'process tree to exit');

  // ── 6. Editor MCP lease: isolated while idle, never waits on a chat turn ──
  const slow = generateAntigravityText(request('SLOW'), new AbortController().signal, options());
  await waitFor(() => antigravityMcpLeaseStateForTest().activeKey === 'isolated', 5_000, 'isolated lease');
  assert.equal(await slow, 'Ahlan ya gama3a');
  assert.equal(antigravityMcpLeaseStateForTest().activeCount, 0, 'lease released');
  const release = await acquireEditorMcp({
    agyPath: 'C:\\fake\\agy.exe', mcpUrl: 'http://127.0.0.1:5299/api/external-mcp/mcp', mcpToken: 'tok', command: fakeCommand(),
  });
  try {
    const during = await Promise.race([
      generateAntigravityText(request('hello'), new AbortController().signal, options()),
      new Promise<string>((resolve) => setTimeout(() => resolve('DEADLOCK'), 8_000)),
    ]);
    assert.equal(during, 'Ahlan ya gama3a', 'a text run inside a chat turn does not wait for the turn');
  } finally {
    await release();
  }

  // ── 7. Concurrency slot: overlapping runs all complete ─────────────────────
  const many = await Promise.all([1, 2, 3, 4].map(() => generateAntigravityText(request('SLOW'), new AbortController().signal, options())));
  assert.deepEqual(many, Array(4).fill('Ahlan ya gama3a'));

  assert.deepEqual(uncaught, [], 'no uncaught exceptions');
} finally {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await rm(dir, { recursive: true, force: true }).catch(() => undefined);
}
console.log('text-runner.verify: risk gate, stdin prompt, tool-less settings, HTTP errors, parsing, abort, MCP lease and slot OK');
