// Resumable (multipart) upload limits — light module (no imports) so the
// upload plugin (server/plugins/upload-multipart.ts) and the server
// preflight (server/server-preflight.ts) share one source of truth,
// following the upload-limits.ts pattern. Runtime behaviour is unchanged
// from the original inline envLimit parse: a positive numeric value wins
// (floored, clamped to MAX_SAFE_INTEGER), anything else falls back to the
// default — the per-knob state just makes that fallback visible instead
// of silent. That silence mattered: a typo in UPLOAD_MULTIPART_MAX_BYTES
// silently restored the 2x per-file-cap total (40 GiB by default), and a
// total below the per-file cap silently made large resumable uploads
// impossible even though UPLOAD_MAX_BYTES allowed them.

export const MULTIPART_IDLE_TTL_ENV = 'UPLOAD_MULTIPART_IDLE_TTL_MS';
export const MULTIPART_ABSOLUTE_TTL_ENV = 'UPLOAD_MULTIPART_ABSOLUTE_TTL_MS';
export const MULTIPART_ACTIVE_GRACE_ENV = 'UPLOAD_MULTIPART_ACTIVE_GRACE_MS';
export const MULTIPART_MAX_SESSIONS_ENV = 'UPLOAD_MULTIPART_MAX_SESSIONS';
export const MULTIPART_MAX_BYTES_ENV = 'UPLOAD_MULTIPART_MAX_BYTES';

export const DEFAULT_MULTIPART_IDLE_TTL_MS = 2 * 60 * 60_000;
export const DEFAULT_MULTIPART_ABSOLUTE_TTL_MS = 24 * 60 * 60_000;
export const DEFAULT_MULTIPART_ACTIVE_GRACE_MS = 2 * 60_000;
export const DEFAULT_MULTIPART_MAX_SESSIONS = 32;

const MAX_SAFE_BYTES = Number.MAX_SAFE_INTEGER;

export interface MultipartLimits {
  readonly idleTtlMs: number;
  readonly absoluteTtlMs: number;
  readonly activeGraceMs: number;
  readonly maxSessions: number;
  readonly maxBytes: number;
}

export type MultipartKnobState = 'unset' | 'valid' | 'invalid' | 'clamped';

export interface MultipartKnobResolution {
  readonly envName: string;
  readonly state: MultipartKnobState;
  /** Value the upload plugin will actually use. */
  readonly effective: number;
  readonly defaultValue: number;
}

export interface MultipartLimitsResolution {
  readonly limits: MultipartLimits;
  readonly knobs: readonly MultipartKnobResolution[];
  /** True when at least one knob was configured (valid, invalid or clamped). */
  readonly anyConfigured: boolean;
}

/** Default total cap: twice the per-file cap, saturated at MAX_SAFE_INTEGER. */
export function defaultMultipartMaxBytes(perFileMaxBytes: number): number {
  return perFileMaxBytes > Math.floor(MAX_SAFE_BYTES / 2)
    ? MAX_SAFE_BYTES
    : perFileMaxBytes * 2;
}

function resolveKnob(
  envName: string,
  raw: string | undefined,
  defaultValue: number,
): MultipartKnobResolution {
  if (raw === undefined || raw.trim() === '') {
    return { envName, state: 'unset', effective: defaultValue, defaultValue };
  }
  const parsed = Math.floor(Number(raw));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { envName, state: 'invalid', effective: defaultValue, defaultValue };
  }
  if (parsed > MAX_SAFE_BYTES) {
    return { envName, state: 'clamped', effective: MAX_SAFE_BYTES, defaultValue };
  }
  return { envName, state: 'valid', effective: parsed, defaultValue };
}

export function resolveMultipartLimitsEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
  perFileMaxBytes: number,
): MultipartLimitsResolution {
  const knobs = [
    resolveKnob(MULTIPART_IDLE_TTL_ENV, env[MULTIPART_IDLE_TTL_ENV], DEFAULT_MULTIPART_IDLE_TTL_MS),
    resolveKnob(MULTIPART_ABSOLUTE_TTL_ENV, env[MULTIPART_ABSOLUTE_TTL_ENV], DEFAULT_MULTIPART_ABSOLUTE_TTL_MS),
    resolveKnob(MULTIPART_ACTIVE_GRACE_ENV, env[MULTIPART_ACTIVE_GRACE_ENV], DEFAULT_MULTIPART_ACTIVE_GRACE_MS),
    resolveKnob(MULTIPART_MAX_SESSIONS_ENV, env[MULTIPART_MAX_SESSIONS_ENV], DEFAULT_MULTIPART_MAX_SESSIONS),
    resolveKnob(MULTIPART_MAX_BYTES_ENV, env[MULTIPART_MAX_BYTES_ENV], defaultMultipartMaxBytes(perFileMaxBytes)),
  ] as const;
  return {
    limits: {
      idleTtlMs: knobs[0].effective,
      absoluteTtlMs: knobs[1].effective,
      activeGraceMs: knobs[2].effective,
      maxSessions: knobs[3].effective,
      maxBytes: knobs[4].effective,
    },
    knobs,
    anyConfigured: knobs.some((knob) => knob.state !== 'unset'),
  };
}
