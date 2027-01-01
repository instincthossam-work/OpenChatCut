// Per-file upload size cap — light module (no imports) so both the R2
// storage layer (server/r2.ts, which pulls the AWS SDK) and the server
// preflight (server/server-preflight.ts) share one source of truth,
// following the resolveDerivativeConcurrencyEnv pattern
// (server/derivative-queue.ts). Runtime behaviour is unchanged from the
// original inline parse in r2.ts: a positive UPLOAD_MAX_BYTES overrides
// the finite 20 GiB default, anything else falls back to it — the state
// just makes that fallback visible instead of silent (a typo here
// silently re-opens a 20 GiB single-upload disk-fill on a small VPS).

export const UPLOAD_MAX_BYTES_ENV = 'UPLOAD_MAX_BYTES';

/** Finite default: large enough for long-form source masters while bounding disk/R2 abuse. */
export const DEFAULT_UPLOAD_MAX_BYTES = 20 * 1024 ** 3;

const MAX_SAFE_BYTES = Number.MAX_SAFE_INTEGER;

export type UploadMaxBytesEnvState = 'unset' | 'valid' | 'invalid';

export interface UploadMaxBytesEnvResolution {
  readonly envName: string;
  readonly state: UploadMaxBytesEnvState;
  /** Cap in bytes that uploads will actually be held to. */
  readonly effective: number;
  readonly defaultValue: number;
}

export function resolveUploadMaxBytesEnv(
  value: string | undefined = process.env[UPLOAD_MAX_BYTES_ENV],
): UploadMaxBytesEnvResolution {
  const base = { envName: UPLOAD_MAX_BYTES_ENV, defaultValue: DEFAULT_UPLOAD_MAX_BYTES };
  const raw = value?.trim();
  if (!raw) return { ...base, state: 'unset', effective: DEFAULT_UPLOAD_MAX_BYTES };
  const parsed = Math.floor(Number(raw));
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { ...base, state: 'invalid', effective: DEFAULT_UPLOAD_MAX_BYTES };
  }
  return { ...base, state: 'valid', effective: Math.min(parsed, MAX_SAFE_BYTES) };
}

/** A positive UPLOAD_MAX_BYTES overrides the finite 20 GiB application default. */
export function configuredUploadMaxBytes(): number | null {
  const resolved = resolveUploadMaxBytesEnv();
  return resolved.state === 'valid' ? resolved.effective : null;
}

export function effectiveUploadMaxBytes(): number {
  return resolveUploadMaxBytesEnv().effective;
}
