// OPENCHATCUT_SKILLS_DIR resolution, shared by the runtime
// (server/skills-files.ts skillFilesRoot) and the server preflight
// (server/server-preflight.ts) so the readiness check reports the exact
// directory the server would use. Light module on purpose: skills-files.ts
// imports the keystore (which resolves the active runtime profile at
// import time), and the preflight must stay side-effect free.
//
// The value reaches the runtime through the keystore, which trims every
// stored value (normalizeStoredValue) whether it was seeded from the
// environment or saved from the settings UI — so blank/whitespace means
// "unset" here too, and the default is ~/.openchatcut/skills. A configured
// value is taken as-is: relative paths resolve against the process cwd at
// fs time, and a path outside the persistent volume silently loses the
// mirrored custom skills on container redeploy (the preflight warns).
import { join } from 'node:path';

export const SKILLS_DIR_ENV = 'OPENCHATCUT_SKILLS_DIR';

export interface SkillsDirEnvResolution {
  readonly envName: typeof SKILLS_DIR_ENV;
  readonly state: 'unset' | 'configured';
  /** Directory the runtime actually uses (configured value, or default). */
  readonly effective: string;
}

/**
 * Resolve the skills directory from a raw configured value (env or
 * keystore) and the home directory the default hangs off. Reporting and
 * runtime share this so they can never disagree.
 */
export function resolveSkillsDirEnv(
  raw: string | undefined,
  homeDir: string,
): SkillsDirEnvResolution {
  const configured = raw?.trim();
  if (!configured) {
    return {
      envName: SKILLS_DIR_ENV,
      state: 'unset',
      effective: join(homeDir, '.openchatcut', 'skills'),
    };
  }
  return { envName: SKILLS_DIR_ENV, state: 'configured', effective: configured };
}
