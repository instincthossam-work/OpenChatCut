// MEDIA_DIR resolution, shared by the runtime (server/media-dir.ts
// uploadDir) and the server preflight (server/server-preflight.ts) so the
// readiness check reports the exact asset directory the server would use.
// Light module on purpose: media-dir.ts imports the keystore (which
// resolves the active runtime profile at import time), and the preflight
// must stay side-effect free.
//
// The value reaches the runtime through the keystore, which trims every
// stored value (normalizeStoredValue) whether it was seeded from the
// environment or saved from the settings UI — so blank/whitespace means
// "unset" here too. A configured value must be absolute (~/ expands
// against the home directory); anything else — a relative path above
// all — is silently IGNORED at runtime and uploads fall back to the
// profile default, which is exactly the kind of typo a Coolify form
// produces and nobody notices until assets land somewhere unexpected.
// The state makes that fallback visible. A valid absolute path outside
// the persistent volume is honoured as-is, so on a server deployment
// the uploaded assets die with the container on redeploy (the
// preflight warns; the runtime behaviour is unchanged).
import { isAbsolute, resolve } from 'node:path';

export const MEDIA_DIR_ENV = 'MEDIA_DIR';

export interface MediaDirEnvResolution {
  readonly envName: typeof MEDIA_DIR_ENV;
  readonly state: 'unset' | 'valid' | 'invalid';
  /** Trimmed configured value, when one was set (valid or invalid). */
  readonly requested?: string;
  /** Expanded absolute asset directory, or null when unset/invalid —
   *  null means the runtime falls back to the profile default. */
  readonly effective: string | null;
}

/**
 * Resolve MEDIA_DIR from a raw configured value (env or keystore) and
 * the home directory ~/ expands against. Reporting and runtime share
 * this so they can never disagree.
 */
export function resolveMediaDirEnv(
  raw: string | undefined,
  homeDir: string,
): MediaDirEnvResolution {
  const configured = raw?.trim();
  if (!configured) {
    return { envName: MEDIA_DIR_ENV, state: 'unset', effective: null };
  }
  const expanded = configured === '~'
    ? homeDir
    : configured.replace(/^~(?=\/)/, homeDir);
  if (!isAbsolute(expanded)) {
    return {
      envName: MEDIA_DIR_ENV,
      state: 'invalid',
      requested: configured,
      effective: null,
    };
  }
  return {
    envName: MEDIA_DIR_ENV,
    state: 'valid',
    requested: configured,
    effective: resolve(expanded),
  };
}
