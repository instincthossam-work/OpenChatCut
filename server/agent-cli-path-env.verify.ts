// Configured agent-CLI paths: the shared resolver behind the four
// installation resolvers and the server-preflight agent-cli-paths check.
// A configured override that is not an executable file is silently
// ignored at runtime, so `invalid` here must mean exactly that.
// Real temp files/dirs only; env is injected, nothing reads process.env
// except where a case says so.
// npx tsx server/agent-cli-path-env.verify.ts
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import {
  AGENT_CLI_PATH_DESCRIPTORS,
  ANTIGRAVITY_CLI_PATH_DESCRIPTOR,
  CLAUDE_CODE_CLI_PATH_DESCRIPTOR,
  CODEX_CLI_PATH_DESCRIPTOR,
  COPILOT_CLI_PATH_DESCRIPTOR,
  agentCliConfiguredCandidates,
  agentCliExecutableNames,
  agentCliPathCandidates,
  isAgentCliExecutable,
  resolveAgentCliPathsEnv,
  type AgentCliPathEnvResolution,
} from './agent-cli-path-env.ts';

const root = await mkdtemp(join(tmpdir(), 'openchatcut-agent-cli-path-verify-'));
const binDir = join(root, 'bin');
const otherBinDir = join(root, 'other-bin');
await mkdir(binDir, { recursive: true });
await mkdir(otherBinDir, { recursive: true });

async function makeFile(path: string, executable: boolean): Promise<string> {
  await writeFile(path, '#!/bin/sh\nexit 0\n');
  await chmod(path, executable ? 0o755 : 0o644);
  return path;
}

const realTool = await makeFile(join(binDir, 'real-tool'), true);
const plainFile = await makeFile(join(binDir, 'plain-file'), false);
const bareTool = await makeFile(join(binDir, 'my-agent'), true);
const cmdShim = await makeFile(join(binDir, 'shim.cmd'), true);
const exeTool = await makeFile(join(binDir, 'native.exe'), true);

function byId(
  resolutions: AgentCliPathEnvResolution[],
  id: AgentCliPathEnvResolution['id'],
): AgentCliPathEnvResolution {
  const found = resolutions.find((entry) => entry.id === id);
  assert.ok(found, `resolution for ${id} exists`);
  return found;
}

try {
  // --- descriptors: the four agents, env names, Windows policies ---------
  assert.deepEqual(
    AGENT_CLI_PATH_DESCRIPTORS.map((entry) => [entry.id, entry.envName, entry.defaultCommand]),
    [
      ['codex', 'OPENCHATCUT_CODEX_PATH', 'codex'],
      ['claude-code', 'OPENCHATCUT_CLAUDE_CODE_PATH', 'claude'],
      ['antigravity', 'OPENCHATCUT_ANTIGRAVITY_PATH', 'agy'],
      ['copilot', 'OPENCHATCUT_COPILOT_PATH', 'copilot'],
    ],
    'four descriptors in order with their env names and default commands',
  );
  assert.equal(CODEX_CLI_PATH_DESCRIPTOR.windowsExtensionPolicy, 'exe-cmd-bat');
  assert.equal(CLAUDE_CODE_CLI_PATH_DESCRIPTOR.windowsExtensionPolicy, 'exe-cmd-bat');
  assert.equal(ANTIGRAVITY_CLI_PATH_DESCRIPTOR.windowsExtensionPolicy, 'exe-only');
  assert.equal(COPILOT_CLI_PATH_DESCRIPTOR.windowsExtensionPolicy, 'exe-only');

  // --- Windows executable-name expansion -----------------------------------
  assert.deepEqual(agentCliExecutableNames(CODEX_CLI_PATH_DESCRIPTOR, 'codex', 'win32'),
    ['codex.exe', 'codex.cmd', 'codex.bat'], 'codex expands to exe/cmd/bat on Windows');
  assert.deepEqual(agentCliExecutableNames(CLAUDE_CODE_CLI_PATH_DESCRIPTOR, 'claude.CMD', 'win32'),
    ['claude.CMD'], 'an accepted extension is tried as-is (case-insensitive)');
  assert.deepEqual(agentCliExecutableNames(ANTIGRAVITY_CLI_PATH_DESCRIPTOR, 'agy', 'win32'),
    ['agy.exe'], 'antigravity expands to .exe only on Windows');
  assert.deepEqual(agentCliExecutableNames(COPILOT_CLI_PATH_DESCRIPTOR, 'copilot.bat', 'win32'),
    [], 'a .bat shim yields no candidates for an exe-only agent');
  assert.deepEqual(agentCliExecutableNames(ANTIGRAVITY_CLI_PATH_DESCRIPTOR, 'agy.exe', 'win32'),
    ['agy.exe'], 'an .exe name is tried as-is for an exe-only agent');
  assert.deepEqual(agentCliExecutableNames(ANTIGRAVITY_CLI_PATH_DESCRIPTOR, 'agy.cmd', 'linux'),
    ['agy.cmd'], 'POSIX never expands or rejects by extension');

  // --- candidate construction ------------------------------------------------
  assert.deepEqual(
    agentCliConfiguredCandidates(CODEX_CLI_PATH_DESCRIPTOR, { env: {} }),
    [], 'unset override yields no candidates');
  assert.deepEqual(
    agentCliConfiguredCandidates(CODEX_CLI_PATH_DESCRIPTOR,
      { env: { OPENCHATCUT_CODEX_PATH: '   ' } }),
    [], 'blank override yields no candidates');
  assert.deepEqual(
    agentCliConfiguredCandidates(CODEX_CLI_PATH_DESCRIPTOR,
      { env: { OPENCHATCUT_CODEX_PATH: `  ${realTool}  ` } }),
    [realTool], 'a configured path is trimmed and resolved as one candidate');
  assert.deepEqual(
    agentCliConfiguredCandidates(CODEX_CLI_PATH_DESCRIPTOR,
      { env: { OPENCHATCUT_CODEX_PATH: './bin/real-tool' }, cwd: root }),
    [resolve(root, './bin/real-tool')],
    'a relative path with a separator resolves against cwd');
  assert.deepEqual(
    agentCliPathCandidates(CODEX_CLI_PATH_DESCRIPTOR, 'codex',
      { env: { PATH: [binDir, otherBinDir].join(delimiter) }, platform: 'win32' }),
    [
      join(binDir, 'codex.exe'), join(binDir, 'codex.cmd'), join(binDir, 'codex.bat'),
      join(otherBinDir, 'codex.exe'), join(otherBinDir, 'codex.cmd'), join(otherBinDir, 'codex.bat'),
    ],
    'PATH candidates keep entry order, extensions per entry');
  assert.deepEqual(
    agentCliConfiguredCandidates(ANTIGRAVITY_CLI_PATH_DESCRIPTOR,
      { env: { OPENCHATCUT_ANTIGRAVITY_PATH: 'agy.cmd', PATH: binDir }, platform: 'win32' }),
    [], 'a bare .cmd name is rejected outright for an exe-only agent on Windows');

  // --- executable probe --------------------------------------------------------
  assert.equal(await isAgentCliExecutable(CODEX_CLI_PATH_DESCRIPTOR, realTool), true,
    'a real executable file passes');
  assert.equal(await isAgentCliExecutable(CODEX_CLI_PATH_DESCRIPTOR, join(root, 'missing')), false,
    'a missing path fails');
  assert.equal(await isAgentCliExecutable(CODEX_CLI_PATH_DESCRIPTOR, binDir), false,
    'a directory fails');
  if (process.platform !== 'win32') {
    assert.equal(await isAgentCliExecutable(CODEX_CLI_PATH_DESCRIPTOR, plainFile), false,
      'a non-executable file fails on POSIX');
  }
  assert.equal(await isAgentCliExecutable(ANTIGRAVITY_CLI_PATH_DESCRIPTOR, cmdShim, 'win32'), false,
    'exe-only agents reject a .cmd file on Windows');
  assert.equal(await isAgentCliExecutable(CODEX_CLI_PATH_DESCRIPTOR, cmdShim, 'win32'), true,
    'codex accepts a .cmd shim on Windows');
  assert.equal(await isAgentCliExecutable(COPILOT_CLI_PATH_DESCRIPTOR, exeTool, 'win32'), true,
    'exe-only agents accept a .exe file on Windows');

  // --- resolver: unset / blank --------------------------------------------------
  const unset = await resolveAgentCliPathsEnv({});
  assert.equal(unset.length, 4, 'one resolution per agent');
  assert.ok(unset.every((entry) => entry.state === 'unset'), 'empty env: all unset');
  assert.ok(unset.every((entry) => entry.requested === undefined
    && entry.resolvedPath === undefined), 'unset carries no requested/resolved path');

  const blank = await resolveAgentCliPathsEnv({
    OPENCHATCUT_CODEX_PATH: '',
    OPENCHATCUT_CLAUDE_CODE_PATH: '   ',
  });
  assert.equal(byId(blank, 'codex').state, 'unset', 'empty string counts as unset');
  assert.equal(byId(blank, 'claude-code').state, 'unset', 'whitespace counts as unset');

  // --- resolver: valid absolute path (with trim) --------------------------------
  const valid = await resolveAgentCliPathsEnv({
    OPENCHATCUT_CODEX_PATH: `  ${realTool}  `,
  });
  assert.equal(byId(valid, 'codex').state, 'valid', 'real executable path is valid');
  assert.equal(byId(valid, 'codex').resolvedPath, realTool, 'resolved path is the file');
  assert.equal(byId(valid, 'codex').requested, realTool, 'requested is the trimmed value');
  assert.equal(byId(valid, 'copilot').state, 'unset', 'other agents stay unset');

  // --- resolver: invalid configured values ---------------------------------------
  const missing = await resolveAgentCliPathsEnv({
    OPENCHATCUT_CODEX_PATH: join(root, 'no-such-tool'),
  });
  assert.equal(byId(missing, 'codex').state, 'invalid', 'nonexistent path is invalid');
  assert.equal(byId(missing, 'codex').resolvedPath, undefined, 'invalid has no resolved path');

  const directory = await resolveAgentCliPathsEnv({
    OPENCHATCUT_CLAUDE_CODE_PATH: binDir,
  });
  assert.equal(byId(directory, 'claude-code').state, 'invalid', 'a directory is invalid');

  if (process.platform !== 'win32') {
    const notExecutable = await resolveAgentCliPathsEnv({
      OPENCHATCUT_ANTIGRAVITY_PATH: plainFile,
    });
    assert.equal(byId(notExecutable, 'antigravity').state, 'invalid',
      'a non-executable file is invalid on POSIX');
  }

  // --- resolver: bare name searched on the injected PATH --------------------------
  const bare = await resolveAgentCliPathsEnv({
    OPENCHATCUT_CODEX_PATH: 'my-agent',
    PATH: [otherBinDir, binDir].join(delimiter),
  });
  assert.equal(byId(bare, 'codex').state, 'valid', 'bare name found on PATH is valid');
  assert.equal(byId(bare, 'codex').resolvedPath, bareTool,
    'bare name resolves to the PATH entry holding it');

  const bareMissing = await resolveAgentCliPathsEnv({
    OPENCHATCUT_CODEX_PATH: 'no-such-agent',
    PATH: binDir,
  });
  assert.equal(byId(bareMissing, 'codex').state, 'invalid',
    'bare name absent from PATH is invalid');

  const bareNoPath = await resolveAgentCliPathsEnv({
    OPENCHATCUT_CODEX_PATH: 'my-agent',
  });
  assert.equal(byId(bareNoPath, 'codex').state, 'invalid',
    'bare name with no PATH in env is invalid (injected env is the source)');

  // --- resolver: relative path against cwd -----------------------------------------
  const relative = await resolveAgentCliPathsEnv(
    { OPENCHATCUT_COPILOT_PATH: './bin/real-tool' },
    { cwd: root },
  );
  assert.equal(byId(relative, 'copilot').state, 'valid',
    'relative configured path resolves against the given cwd');
  assert.equal(byId(relative, 'copilot').resolvedPath, realTool);

  // --- resolver: mixed valid + invalid ----------------------------------------------
  const mixed = await resolveAgentCliPathsEnv({
    OPENCHATCUT_CODEX_PATH: realTool,
    OPENCHATCUT_CLAUDE_CODE_PATH: join(root, 'typo-tool'),
    OPENCHATCUT_ANTIGRAVITY_PATH: '   ',
  });
  assert.equal(byId(mixed, 'codex').state, 'valid', 'mixed: valid stays valid');
  assert.equal(byId(mixed, 'claude-code').state, 'invalid', 'mixed: typo stays invalid');
  assert.equal(byId(mixed, 'antigravity').state, 'unset', 'mixed: blank stays unset');
  assert.equal(byId(mixed, 'copilot').state, 'unset', 'mixed: absent stays unset');

  console.log('agent-cli-path-env.verify: all checks passed ✓');
} finally {
  await rm(root, { recursive: true, force: true });
}
