// AGENT_IMPORT_ROOTS parsing/classification, shared by the runtime
// (server/local-path-import.ts) and the server preflight
// (server/server-preflight.ts) so the readiness check judges the exact
// allowlist the server would enforce. Light module on purpose:
// local-path-import.ts imports the keystore, and the preflight must stay
// side-effect free.
//
// The value is seeded from the environment into the keystore (KEY_NAMES)
// and gates every browser-session local-media/import route: a configured
// allowlist is required there, and only paths inside a listed root may be
// read. Nothing validated the entries, so a typo'd or relative root passed
// server:check clean and then every import was refused at use time
// (canonicalRoots silently drops roots that do not resolve), while a
// filesystem-root entry quietly exposed the whole machine to any
// authenticated session. Classification only — runtime behaviour is
// unchanged, and a value saved later from the settings UI overrides the
// env seed and is not visible to the preflight.
import { isAbsolute, parse, resolve } from 'node:path';

export const AGENT_IMPORT_ROOTS_ENV = 'AGENT_IMPORT_ROOTS';

/** Split a configured allowlist into entries (comma/newline separated). */
export function parseAgentImportRoots(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export type AgentImportRootShape = 'absolute' | 'relative' | 'filesystem-root';

/**
 * Shape of one entry, before any filesystem probe. A relative entry is
 * resolved against the process cwd by the containment check, so it
 * silently points wherever the server happened to start; a filesystem
 * root ('/', 'C:\\') contains every path on the machine.
 */
export function agentImportRootShape(entry: string): AgentImportRootShape {
  if (!isAbsolute(entry)) return 'relative';
  return resolve(entry) === parse(resolve(entry)).root
    ? 'filesystem-root'
    : 'absolute';
}

export interface AgentImportRootsEnvResolution {
  readonly state: 'unset' | 'blank' | 'configured';
  /** Parsed entries in order, duplicates included (runtime keeps them). */
  readonly entries: readonly string[];
  /** Entries repeated verbatim after their first occurrence. */
  readonly duplicates: readonly string[];
}

export function resolveAgentImportRootsEnv(
  env: Readonly<Record<string, string | undefined>>,
): AgentImportRootsEnvResolution {
  const raw = env[AGENT_IMPORT_ROOTS_ENV];
  if (raw === undefined) return { state: 'unset', entries: [], duplicates: [] };
  const entries = parseAgentImportRoots(raw);
  if (entries.length === 0) return { state: 'blank', entries, duplicates: [] };
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const entry of entries) {
    if (seen.has(entry)) duplicates.push(entry);
    else seen.add(entry);
  }
  return { state: 'configured', entries, duplicates };
}
