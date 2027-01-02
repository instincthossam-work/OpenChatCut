// Configured agent-CLI paths (OPENCHATCUT_*_PATH): the single source of
// truth shared by the four installation resolvers (codex, claude-code,
// antigravity, copilot) and the server preflight.
//
// Each installation resolver tries the configured candidates FIRST and
// silently falls through to PATH/common/bundled candidates when none of
// them is an executable file — so a typo'd override is ignored and a
// different binary than intended may run, with no warning anywhere.
// resolveAgentCliPathsEnv() mirrors exactly that configured-candidate
// logic so server:check can surface the typo before deploy instead.
//
// The Windows extension policy differs per agent and is preserved as-is:
// codex/claude accept .exe/.cmd/.bat shims, antigravity/copilot accept a
// native .exe only (their execFile/SDK spawn cannot run a .cmd/.bat shim).
import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { delimiter, isAbsolute, join, resolve, sep } from 'node:path';

export const CODEX_PATH_ENV = 'OPENCHATCUT_CODEX_PATH';
export const CLAUDE_CODE_PATH_ENV = 'OPENCHATCUT_CLAUDE_CODE_PATH';
export const ANTIGRAVITY_PATH_ENV = 'OPENCHATCUT_ANTIGRAVITY_PATH';
export const COPILOT_PATH_ENV = 'OPENCHATCUT_COPILOT_PATH';

/** Which Windows executable extensions an agent's CLI may carry. */
export type AgentCliWindowsExtensionPolicy = 'exe-cmd-bat' | 'exe-only';

export interface AgentCliPathDescriptor {
  readonly id: 'codex' | 'claude-code' | 'antigravity' | 'copilot';
  readonly label: string;
  readonly envName: string;
  /** Command name searched on PATH when no override is configured. */
  readonly defaultCommand: string;
  readonly windowsExtensionPolicy: AgentCliWindowsExtensionPolicy;
}

export const CODEX_CLI_PATH_DESCRIPTOR: AgentCliPathDescriptor = {
  id: 'codex',
  label: 'Codex',
  envName: CODEX_PATH_ENV,
  defaultCommand: 'codex',
  windowsExtensionPolicy: 'exe-cmd-bat',
};

export const CLAUDE_CODE_CLI_PATH_DESCRIPTOR: AgentCliPathDescriptor = {
  id: 'claude-code',
  label: 'Claude Code',
  envName: CLAUDE_CODE_PATH_ENV,
  defaultCommand: 'claude',
  windowsExtensionPolicy: 'exe-cmd-bat',
};

export const ANTIGRAVITY_CLI_PATH_DESCRIPTOR: AgentCliPathDescriptor = {
  id: 'antigravity',
  label: 'Antigravity',
  envName: ANTIGRAVITY_PATH_ENV,
  defaultCommand: 'agy',
  windowsExtensionPolicy: 'exe-only',
};

export const COPILOT_CLI_PATH_DESCRIPTOR: AgentCliPathDescriptor = {
  id: 'copilot',
  label: 'Copilot',
  envName: COPILOT_PATH_ENV,
  defaultCommand: 'copilot',
  windowsExtensionPolicy: 'exe-only',
};

export const AGENT_CLI_PATH_DESCRIPTORS: readonly AgentCliPathDescriptor[] = [
  CODEX_CLI_PATH_DESCRIPTOR,
  CLAUDE_CODE_CLI_PATH_DESCRIPTOR,
  ANTIGRAVITY_CLI_PATH_DESCRIPTOR,
  COPILOT_CLI_PATH_DESCRIPTOR,
];

export type AgentCliPathEnv = Readonly<Record<string, string | undefined>>;

export interface AgentCliPathOptions {
  readonly env?: AgentCliPathEnv;
  readonly platform?: NodeJS.Platform;
  /** Base for a relative configured path (default: process.cwd()). */
  readonly cwd?: string;
}

function windowsExtensions(
  policy: AgentCliWindowsExtensionPolicy,
): readonly string[] {
  return policy === 'exe-only' ? ['.exe'] : ['.exe', '.cmd', '.bat'];
}

/**
 * File names to try for a bare command name. On Windows a name that
 * already carries an accepted extension is tried as-is, an extensionless
 * name expands to the policy's extensions in order, and a name carrying
 * a shim extension the policy rejects (.cmd/.bat for exe-only agents)
 * yields no candidates at all.
 */
export function agentCliExecutableNames(
  descriptor: AgentCliPathDescriptor,
  name: string = descriptor.defaultCommand,
  platform: NodeJS.Platform = process.platform,
): string[] {
  if (platform !== 'win32') return [name];
  const accepted = windowsExtensions(descriptor.windowsExtensionPolicy);
  const lower = name.toLowerCase();
  if (accepted.some((extension) => lower.endsWith(extension))) return [name];
  if (/\.(?:exe|cmd|bat)$/i.test(name)) return [];
  return accepted.map((extension) => `${name}${extension}`);
}

/** Every PATH entry joined with the executable names for `name`, in order. */
export function agentCliPathCandidates(
  descriptor: AgentCliPathDescriptor,
  name: string = descriptor.defaultCommand,
  options: AgentCliPathOptions = {},
): string[] {
  const env = options.env ?? process.env;
  const entries = (env.PATH ?? '').split(delimiter).filter(Boolean);
  const names = agentCliExecutableNames(descriptor, name, options.platform);
  return entries.flatMap((entry) => names.map((file) => join(entry, file)));
}

/**
 * Candidates from the configured override alone: trimmed; a value that
 * is absolute or contains a path separator is one resolved path, a bare
 * name is searched on PATH. Unset/blank yields no candidates.
 */
export function agentCliConfiguredCandidates(
  descriptor: AgentCliPathDescriptor,
  options: AgentCliPathOptions = {},
): string[] {
  const env = options.env ?? process.env;
  const configured = env[descriptor.envName]?.trim();
  if (!configured) return [];
  if (isAbsolute(configured) || configured.includes(sep) || configured.includes('/')) {
    return [options.cwd ? resolve(options.cwd, configured) : resolve(configured)];
  }
  return agentCliPathCandidates(descriptor, configured, options);
}

/**
 * True when `candidate` is a file the agent could actually spawn:
 * exe-only agents additionally require a .exe name on Windows, and
 * POSIX requires the execute bit. Never rejects.
 */
export async function isAgentCliExecutable(
  descriptor: AgentCliPathDescriptor,
  candidate: string,
  platform: NodeJS.Platform = process.platform,
): Promise<boolean> {
  if (platform === 'win32'
    && descriptor.windowsExtensionPolicy === 'exe-only'
    && !/\.exe$/i.test(candidate)) return false;
  try {
    const info = await stat(candidate);
    if (!info.isFile()) return false;
    if (platform !== 'win32') await access(candidate, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export interface AgentCliPathEnvResolution {
  readonly id: AgentCliPathDescriptor['id'];
  readonly label: string;
  readonly envName: string;
  /** unset: no override; valid: an executable candidate was found;
   *  invalid: configured but nothing executable — silently ignored at
   *  runtime in favour of auto-detection. */
  readonly state: 'unset' | 'valid' | 'invalid';
  /** Trimmed configured value (a path/name, never a secret). */
  readonly requested?: string;
  /** First executable configured candidate, when valid. */
  readonly resolvedPath?: string;
}

/**
 * Resolve every agent's configured override against `env` (default:
 * process.env), in descriptor order. Only the configured candidates are
 * probed — auto-detection fallbacks are deliberately not consulted, so
 * `invalid` means exactly "this override will be silently ignored".
 */
export async function resolveAgentCliPathsEnv(
  env: AgentCliPathEnv = process.env,
  options: Omit<AgentCliPathOptions, 'env'> = {},
): Promise<AgentCliPathEnvResolution[]> {
  const resolutions: AgentCliPathEnvResolution[] = [];
  for (const descriptor of AGENT_CLI_PATH_DESCRIPTORS) {
    const requested = env[descriptor.envName]?.trim();
    if (!requested) {
      resolutions.push({
        id: descriptor.id, label: descriptor.label,
        envName: descriptor.envName, state: 'unset',
      });
      continue;
    }
    const candidates = agentCliConfiguredCandidates(descriptor, { ...options, env });
    let resolvedPath: string | undefined;
    for (const candidate of candidates) {
      if (await isAgentCliExecutable(descriptor, candidate, options.platform)) {
        resolvedPath = candidate;
        break;
      }
    }
    resolutions.push({
      id: descriptor.id,
      label: descriptor.label,
      envName: descriptor.envName,
      state: resolvedPath ? 'valid' : 'invalid',
      requested,
      ...(resolvedPath ? { resolvedPath } : {}),
    });
  }
  return resolutions;
}
