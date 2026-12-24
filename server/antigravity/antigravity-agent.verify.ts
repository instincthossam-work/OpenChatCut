import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  isSupportedAntigravityVersion,
  resolveAntigravityCli,
  selectAntigravityExecutable,
  MINIMUM_ANTIGRAVITY_VERSION,
} from './installation.ts';
import { antigravityCommand } from './command.ts';
import {
  translateAntigravityLine,
  antigravityCommandArgs,
  type PendingToolUse,
} from './turn-runner.ts';
import { parseAntigravityTurnRequest } from '../plugins/antigravity-agent.ts';
import { KEY_NAMES, seedKeystore } from '../keystore.ts';
import {
  antigravityProviderForModel,
  resolveAntigravityModelCapabilities,
  type ModelIdentity,
} from '../../shared/model-capabilities.ts';
import {
  antigravitySessionKey,
  recallAntigravitySession,
  rememberAntigravitySession,
  forgetAntigravitySession,
  resetAntigravitySessionsForTest,
  antigravitySessionCountForTest,
} from './resume-store.ts';

// ── 1. Version gate ──────────────────────────────────────────────────────────
assert.equal(MINIMUM_ANTIGRAVITY_VERSION, '1.0.0');
assert.equal(isSupportedAntigravityVersion('1.0.0'), true);
assert.equal(isSupportedAntigravityVersion('1.0.82'), true);
assert.equal(isSupportedAntigravityVersion('1.2.0'), true);
assert.equal(isSupportedAntigravityVersion('2.0.0'), true);
assert.equal(isSupportedAntigravityVersion('0.9.9'), false);
assert.equal(isSupportedAntigravityVersion('0.1.0'), false);
assert.equal(isSupportedAntigravityVersion(null), false,
  'an unreadable version is treated as unsupported, not assumed good');
assert.equal(isSupportedAntigravityVersion(''), false);

// ── 2. Installation discovery and selection ──────────────────────────────────
const cliOverride = process.env.OPENCHATCUT_ANTIGRAVITY_PATH;
const tempFixture = await mkdtemp(join(tmpdir(), 'antigravity-test-'));
try {
  const cmd = join(tempFixture, 'agy.cmd');
  const bat = join(tempFixture, 'agy.bat');
  const native = join(tempFixture, 'agy.exe');
  await Promise.all([cmd, bat, native].map((path) => writeFile(path, 'fixture')));
  // The resolver requires the execute bit off Windows, and a written fixture has none:
  // without this the env-override assertion below passes on Windows only.
  await chmod(native, 0o755);

  assert.equal(
    await selectAntigravityExecutable([cmd, bat, native], 'win32'),
    native,
    'Windows shell shims cannot mask a native .exe binary',
  );
  assert.equal(
    await selectAntigravityExecutable([cmd, bat], 'win32'),
    null,
    'shim-only installation is rejected on Windows',
  );

  const nonexistent = join(tempFixture, 'nonexistent.exe');
  assert.equal(
    await selectAntigravityExecutable([nonexistent], 'win32'),
    null,
    'non-existent binary is rejected',
  );

  // Env override
  process.env.OPENCHATCUT_ANTIGRAVITY_PATH = native;
  assert.equal(await resolveAntigravityCli(), native, 'OPENCHATCUT_ANTIGRAVITY_PATH resolves directly');
} finally {
  await rm(tempFixture, { recursive: true, force: true });
  if (cliOverride === undefined) delete process.env.OPENCHATCUT_ANTIGRAVITY_PATH;
  else process.env.OPENCHATCUT_ANTIGRAVITY_PATH = cliOverride;
}

// ── 3. Command arguments construction ────────────────────────────────────────
const req = {
  requestId: 'turn-123',
  system: 'Custom system prompt',
  prompt: 'Cut clip at 5 seconds',
  projectId: 'proj-abc',
  model: 'gemini-3.8-flash-high',
  reasoningEffort: 'high',
  conversationId: 'conv-xyz',
};
const args = antigravityCommandArgs(req);
assert.ok(args.includes('--print'), 'includes --print');
assert.ok(args.includes('--output-format') && args[args.indexOf('--output-format') + 1] === 'stream-json',
  'specifies stream-json output format');
assert.ok(args.includes('--dangerously-skip-permissions'), 'skips interactive prompts');
assert.ok(args.includes('--disable-slash-commands'), 'disables slash commands');
assert.ok(args.includes('--model') && args[args.indexOf('--model') + 1] === 'gemini-3.8-flash-high',
  'specifies selected model');
assert.ok(args.includes('--effort') && args[args.indexOf('--effort') + 1] === 'high',
  'specifies reasoning effort');
assert.ok(args.includes('--conversation') && args[args.indexOf('--conversation') + 1] === 'conv-xyz',
  'specifies conversation id for resume');

const cmd = antigravityCommand('C:\\bin\\agy.exe', ['models'], 'win32');
assert.equal(cmd.executable, 'C:\\bin\\agy.exe');
assert.deepEqual(cmd.args, ['models']);

// ── 4. Stream JSON event translation ─────────────────────────────────────────
const pendingTools = new Map<string, PendingToolUse>();

// Session init
const sessionEvents = translateAntigravityLine({
  type: 'system',
  subtype: 'init',
  conversation_id: 'conv-session-1',
}, pendingTools);
assert.deepEqual(sessionEvents, [{ type: 'session', conversationId: 'conv-session-1' }]);

// Assistant thinking delta
const thinkingEvents = translateAntigravityLine({
  type: 'assistant',
  message: {
    content: [{ type: 'thinking', thinking: 'Analyzing timeline...' }],
  },
}, pendingTools);
assert.equal(thinkingEvents.length, 1);
assert.equal(thinkingEvents[0]?.type, 'thinking-delta');
assert.equal((thinkingEvents[0] as { delta: string }).delta, 'Analyzing timeline...');

// Assistant text delta
const textEvents = translateAntigravityLine({
  type: 'assistant',
  message: {
    content: [{ type: 'text', text: 'Splitting timeline now.' }],
  },
}, pendingTools);
assert.equal(textEvents.length, 1);
assert.equal(textEvents[0]?.type, 'text-delta');
assert.equal((textEvents[0] as { delta: string }).delta, 'Splitting timeline now.');

// Tool call start
const toolStartEvents = translateAntigravityLine({
  type: 'assistant',
  message: {
    content: [{
      type: 'tool_use',
      id: 'call-1',
      name: 'split_clip',
      input: { clipId: 'c1', time: 5.0 },
    }],
  },
}, pendingTools);
assert.equal(toolStartEvents.length, 1);
assert.equal(toolStartEvents[0]?.type, 'tool-start');
assert.equal((toolStartEvents[0] as { name: string }).name, 'split_clip');
assert.ok(pendingTools.has('call-1'));

// Tool call result
const toolEndEvents = translateAntigravityLine({
  type: 'user',
  message: {
    content: [{
      type: 'tool_result',
      tool_use_id: 'call-1',
      content: '{"success":true}',
      is_error: false,
    }],
  },
}, pendingTools);
assert.equal(toolEndEvents.length, 1);
assert.equal(toolEndEvents[0]?.type, 'tool-end');
assert.equal((toolEndEvents[0] as { name: string }).name, 'split_clip');
assert.equal((toolEndEvents[0] as { success: boolean }).success, true);
assert.ok(!pendingTools.has('call-1'), 'pending tool was cleared');

// Result event with modelUsage
const resultEvents = translateAntigravityLine({
  type: 'result',
  subtype: 'success',
  modelUsage: {
    'gemini-3.8-flash-high': {
      inputTokens: 1200,
      outputTokens: 350,
      contextWindow: 1048576,
    },
  },
}, pendingTools);
assert.equal(resultEvents.length, 2);
assert.equal(resultEvents[0]?.type, 'context-usage');
assert.equal((resultEvents[0] as { inputTokens: number }).inputTokens, 1200);
assert.equal((resultEvents[0] as { outputTokens: number }).outputTokens, 350);
assert.equal(resultEvents[1]?.type, 'done');

// Error event
const errorEvents = translateAntigravityLine({
  type: 'error',
  message: 'Authentication expired.',
}, pendingTools);
assert.equal(errorEvents.length, 2);
assert.equal(errorEvents[0]?.type, 'error');
assert.equal((errorEvents[0] as { message: string }).message, 'Authentication expired.');
assert.equal(errorEvents[1]?.type, 'done');

// ── 5. Turn request parsing & keystore fallbacks ────────────────────────────
seedKeystore({
  ...Object.fromEntries(KEY_NAMES.map((name) => [name, ''])),
  ANTIGRAVITY_MODEL: 'gemini-3.8-flash-high',
  ANTIGRAVITY_REASONING_EFFORT: 'medium',
});

const minimalTurnBody = {
  requestId: 'req-turn-parse',
  prompt: 'Edit video',
  projectId: 'proj-1',
};
const parsedDefault = parseAntigravityTurnRequest(minimalTurnBody);
assert.equal(parsedDefault.model, 'gemini-3.8-flash-high', 'falls back to stored model');
assert.equal(parsedDefault.reasoningEffort, 'medium', 'falls back to stored effort');

const parsedExplicit = parseAntigravityTurnRequest({
  ...minimalTurnBody,
  model: 'gemini-3.8-pro',
  reasoningEffort: 'high',
});
assert.equal(parsedExplicit.model, 'gemini-3.8-pro', 'explicit model wins');
assert.equal(parsedExplicit.reasoningEffort, 'high', 'explicit effort wins');

const parsedSuppressed = parseAntigravityTurnRequest({
  ...minimalTurnBody,
  reasoningEffort: null,
});
assert.equal(parsedSuppressed.reasoningEffort, undefined, 'null effort suppresses stored effort');

assert.throws(
  () => parseAntigravityTurnRequest({ ...minimalTurnBody, reasoningEffort: 'invalid effort!@#' }),
  /reasoningEffort is invalid/,
  'invalid reasoning effort is rejected',
);

// ── 6. Provider attribution & model capabilities ────────────────────────────
assert.equal(antigravityProviderForModel('gemini-3.8-flash-high'), 'gemini');
assert.equal(antigravityProviderForModel('claude-3-7-sonnet'), 'anthropic');
assert.equal(antigravityProviderForModel('gpt-5.5'), 'openai');
assert.equal(antigravityProviderForModel('custom-model'), 'gemini',
  'unknown Antigravity models default to gemini');

const identity: ModelIdentity = {
  backend: 'antigravity',
  provider: 'gemini',
  modelId: 'gemini-3.8-flash-high',
};
const caps = resolveAntigravityModelCapabilities(identity, {
  contextWindowTokens: 1_048_576,
  maxInputTokens: 1_000_000,
  maxOutputTokens: 64_000,
  supportsTools: true,
  supportsVision: true,
  reasoningEfforts: ['low', 'medium', 'high'],
});
assert.equal(caps.contextWindowTokens.value, 1_048_576);
assert.equal(caps.contextWindowTokens.estimated, false);
assert.equal(caps.supportsReasoning.value, true);
assert.equal(caps.supportsImages.value, true);

// Settings override outranks runtime
const capsOverridden = resolveAntigravityModelCapabilities(identity, {
  contextWindowTokens: 1_048_576,
  maxInputTokens: 1_000_000,
  maxOutputTokens: 64_000,
  supportsTools: true,
  supportsVision: true,
  reasoningEfforts: ['low', 'medium', 'high'],
}, [{ ...identity, contextWindowTokens: 500_000 }]);
assert.equal(capsOverridden.contextWindowTokens.value, 500_000);
assert.equal(capsOverridden.contextWindowTokens.source, 'settings-override');

// ── 7. Session resume store ──────────────────────────────────────────────────
resetAntigravitySessionsForTest();
assert.equal(antigravitySessionCountForTest(), 0);

const scope = { projectId: 'p1', sessionGeneration: 'g1', model: 'm1' };
const key = antigravitySessionKey(scope);
assert.equal(recallAntigravitySession(key), null);

rememberAntigravitySession(key, 'conv-12345');
assert.equal(recallAntigravitySession(key), 'conv-12345');
assert.equal(antigravitySessionCountForTest(), 1);

forgetAntigravitySession(key);
assert.equal(recallAntigravitySession(key), null);
assert.equal(antigravitySessionCountForTest(), 0);

// LRU eviction test (MAX_ENTRIES = 64)
resetAntigravitySessionsForTest();
for (let i = 0; i < 70; i += 1) {
  rememberAntigravitySession(`key-${i}`, `session-${i}`);
}
assert.equal(antigravitySessionCountForTest(), 64, 'store caps at MAX_ENTRIES');
assert.equal(recallAntigravitySession('key-0'), null, 'oldest session was evicted');
assert.equal(recallAntigravitySession('key-69'), 'session-69', 'recent session exists');

resetAntigravitySessionsForTest();
console.log('antigravity-agent.verify: version gate, discovery, commands, stream translation, parsing, capabilities and resume store OK');
