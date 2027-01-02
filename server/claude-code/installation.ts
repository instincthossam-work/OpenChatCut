import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  agentCliConfiguredCandidates,
  agentCliPathCandidates,
  CLAUDE_CODE_CLI_PATH_DESCRIPTOR,
  isAgentCliExecutable,
} from '../agent-cli-path-env.ts';
import { claudeCodeCommand } from './command.ts';

const VERSION_TIMEOUT_MS = 10_000;
const VERSION_OUTPUT_LIMIT = 16 * 1024;
/**
 * Floor covering every flag this backend passes: --mcp-config / --strict-mcp-config /
 * --output-format stream-json, plus the sandbox flags added for the hardened turn
 * run (--restricted, --disallowedTools, --permission-prompts). 2.1.263 is the version
 * that combination was verified against; an older CLI must not be driven with it.
 */
export const MINIMUM_CLAUDE_CODE_VERSION = '2.1.263';

export interface ClaudeCodeInstallation {
  readonly installed: boolean;
  readonly supported: boolean;
  readonly path: string | null;
  readonly version: string | null;
}

function commonCandidates(): string[] {
  const home = homedir();
  if (process.platform === 'win32') {
    return [
      process.env.APPDATA ? join(process.env.APPDATA, 'npm', 'claude.cmd') : '',
      process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Programs', 'claude', 'claude.exe') : '',
      process.env.USERPROFILE ? join(process.env.USERPROFILE, '.local', 'bin', 'claude.exe') : '',
    ].filter(Boolean);
  }
  return [
    join(home, '.local', 'bin', 'claude'),
    join(home, '.npm-global', 'bin', 'claude'),
    join(home, '.bun', 'bin', 'claude'),
    join(home, '.volta', 'bin', 'claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
    '/usr/bin/claude',
  ];
}

export async function resolveClaudeCodeCli(): Promise<string | null> {
  const candidates = [
    ...agentCliConfiguredCandidates(CLAUDE_CODE_CLI_PATH_DESCRIPTOR),
    ...agentCliPathCandidates(CLAUDE_CODE_CLI_PATH_DESCRIPTOR),
    ...commonCandidates(),
  ];
  const unique = [...new Set(candidates)];
  const checks = await Promise.all(unique.map(async (candidate) => ({
    candidate,
    executable: await isAgentCliExecutable(CLAUDE_CODE_CLI_PATH_DESCRIPTOR, candidate),
  })));
  return checks.find((check) => check.executable)?.candidate ?? null;
}

function parseVersion(output: string): string | null {
  const match = output.match(/\b(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)\b/);
  return match?.[1] ?? null;
}

function versionParts(version: string): readonly number[] {
  return version.split(/[.+-]/, 3).map((part) => Number.parseInt(part, 10));
}

export function isSupportedClaudeCodeVersion(version: string | null): boolean {
  if (!version) return false;
  const actual = versionParts(version);
  const minimum = versionParts(MINIMUM_CLAUDE_CODE_VERSION);
  for (let index = 0; index < minimum.length; index += 1) {
    if (actual[index] !== minimum[index]) return (actual[index] ?? 0) > (minimum[index] ?? 0);
  }
  return true;
}

async function readVersion(path: string): Promise<string | null> {
  const command = claudeCodeCommand(path, ['--version']);
  const { promise, resolve } = Promise.withResolvers<string | null>();
  execFile(command.executable, command.args, {
    encoding: 'utf8',
    timeout: VERSION_TIMEOUT_MS,
    maxBuffer: VERSION_OUTPUT_LIMIT,
    windowsHide: true,
    windowsVerbatimArguments: command.windowsVerbatimArguments,
  }, (error, stdout, stderr) => {
    resolve(error ? null : parseVersion(`${stdout}\n${stderr}`));
  });
  return promise;
}

export async function inspectClaudeCodeInstallation(): Promise<ClaudeCodeInstallation> {
  const path = await resolveClaudeCodeCli();
  if (!path) return { installed: false, supported: false, path: null, version: null };
  const version = await readVersion(path);
  return { installed: true, supported: isSupportedClaudeCodeVersion(version), path, version };
}
