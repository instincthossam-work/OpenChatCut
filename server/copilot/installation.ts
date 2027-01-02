import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  agentCliConfiguredCandidates,
  agentCliPathCandidates,
  COPILOT_CLI_PATH_DESCRIPTOR,
  isAgentCliExecutable,
} from '../agent-cli-path-env.ts';
import { fileURLToPath } from 'node:url';
import { unpackedPath } from '../media-binaries';

const VERSION_TIMEOUT_MS = 10_000;
const VERSION_OUTPUT_LIMIT = 16 * 1024;
/** Floor for the SDK surface the spike relies on (defineTool handlers, assistant.usage).
 * The npm package stays pinned to 1.0.11: 1.0.24 moved the bundled runtime to
 * `@github/copilot-sdk-<platform>` (no resolvable main, no `--version`), so the
 * bundled resolver and version probe below need a separate migration. */
export const MINIMUM_COPILOT_VERSION = '1.0.0';

export interface CopilotInstallation {
  readonly installed: boolean;
  readonly supported: boolean;
  readonly path: string | null;
  readonly version: string | null;
}

/**
 * The npm platform package `@github/copilot-sdk` prefers. Resolving it first
 * lets a bundled install win over whatever the user happens to have on PATH.
 */
function bundledCandidates(): string[] {
  const platformPackage = `@github/copilot-${process.platform}-${process.arch}`;
  try {
    const entry = import.meta.resolve(platformPackage);
    if (!entry?.startsWith('file:')) return [];
    return [fileURLToPath(entry)];
  } catch {
    return [];
  }
}

function commonCandidates(): string[] {
  const home = homedir();
  if (process.platform === 'win32') {
    return [
      process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Programs', 'copilot', 'copilot.exe') : '',
      process.env.USERPROFILE ? join(process.env.USERPROFILE, '.local', 'bin', 'copilot.exe') : '',
    ].filter(Boolean);
  }
  return [
    join(home, '.local', 'bin', 'copilot'),
    join(home, '.npm-global', 'bin', 'copilot'),
    join(home, '.bun', 'bin', 'copilot'),
    join(home, '.volta', 'bin', 'copilot'),
    '/opt/homebrew/bin/copilot',
    '/usr/local/bin/copilot',
    '/usr/bin/copilot',
  ];
}

export async function resolveCopilotCli(): Promise<string | null> {
  const candidates = [
    ...agentCliConfiguredCandidates(COPILOT_CLI_PATH_DESCRIPTOR),
    ...bundledCandidates(),
    ...agentCliPathCandidates(COPILOT_CLI_PATH_DESCRIPTOR),
    ...commonCandidates(),
  ];
  return selectCopilotExecutable(candidates);
}

export async function selectCopilotExecutable(
  candidates: readonly string[],
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  const unique = [...new Set(candidates.map(unpackedPath))];
  const checks = await Promise.all(unique.map(async (candidate) => ({
    candidate,
    executable: await isAgentCliExecutable(COPILOT_CLI_PATH_DESCRIPTOR, candidate, platform),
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

export function isSupportedCopilotVersion(version: string | null): boolean {
  if (!version) return false;
  const actual = versionParts(version);
  const minimum = versionParts(MINIMUM_COPILOT_VERSION);
  for (let index = 0; index < minimum.length; index += 1) {
    if (actual[index] !== minimum[index]) return (actual[index] ?? 0) > (minimum[index] ?? 0);
  }
  return true;
}

async function readVersion(path: string): Promise<string | null> {
  const { promise, resolve: settle } = Promise.withResolvers<string | null>();
  execFile(path, ['--version'], {
    encoding: 'utf8',
    timeout: VERSION_TIMEOUT_MS,
    maxBuffer: VERSION_OUTPUT_LIMIT,
    windowsHide: true,
  }, (error, stdout, stderr) => {
    settle(error ? null : parseVersion(`${stdout}\n${stderr}`));
  });
  return promise;
}

export async function inspectCopilotInstallation(): Promise<CopilotInstallation> {
  const path = await resolveCopilotCli();
  if (!path) return { installed: false, supported: false, path: null, version: null };
  const version = await readVersion(path);
  return { installed: true, supported: isSupportedCopilotVersion(version), path, version };
}
