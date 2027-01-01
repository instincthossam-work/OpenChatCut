// Heavy-export concurrency limit — light module (no imports) so both the
// export runtime (server/plugins/export-runtime.ts) and the server
// preflight (server/server-preflight.ts) share one source of truth,
// following the resolveDerivativeConcurrencyEnv pattern
// (server/derivative-queue.ts). Runtime behaviour is unchanged from the
// original inline parse in export-runtime.ts: unset/invalid falls back to
// 1, numeric values clamp into 1..4 — the state just makes that
// fallback/clamp visible instead of silent.

export const MAX_ACTIVE_EXPORTS_ENV = 'OPENCHATCUT_MAX_ACTIVE_EXPORTS';
export const DEFAULT_MAX_ACTIVE_EXPORTS = 1;
export const MAX_MAX_ACTIVE_EXPORTS = 4;

export type MaxActiveExportsEnvState = 'unset' | 'valid' | 'invalid' | 'clamped';

export interface MaxActiveExportsEnvResolution {
  readonly envName: string;
  readonly state: MaxActiveExportsEnvState;
  /** Exports that may actually run at once, after fallback/clamp. */
  readonly effective: number;
  readonly defaultValue: number;
  readonly maxValue: number;
  /** Parsed integer when the raw value was all digits. */
  readonly requested?: number;
}

export function resolveMaxActiveExportsEnv(
  value: string | undefined = process.env[MAX_ACTIVE_EXPORTS_ENV],
): MaxActiveExportsEnvResolution {
  const base = {
    envName: MAX_ACTIVE_EXPORTS_ENV,
    defaultValue: DEFAULT_MAX_ACTIVE_EXPORTS,
    maxValue: MAX_MAX_ACTIVE_EXPORTS,
  };
  if (typeof value !== 'string' || !value.trim()) {
    return { ...base, state: 'unset', effective: DEFAULT_MAX_ACTIVE_EXPORTS };
  }
  const raw = value.trim();
  if (!/^\d+$/.test(raw)) {
    return { ...base, state: 'invalid', effective: DEFAULT_MAX_ACTIVE_EXPORTS };
  }
  const requested = Number(raw);
  const effective = Math.max(1, Math.min(MAX_MAX_ACTIVE_EXPORTS, requested));
  return {
    ...base,
    state: effective === requested ? 'valid' : 'clamped',
    effective,
    requested,
  };
}

export function resolveMaxActiveExports(
  value: string | undefined = process.env[MAX_ACTIVE_EXPORTS_ENV],
): number {
  return resolveMaxActiveExportsEnv(value).effective;
}
