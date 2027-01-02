// Preview-derivative cache cap — light module (no imports) so the media
// preview plugin (server/plugins/media-preview.ts) and the server
// preflight (server/server-preflight.ts) share one source of truth,
// following the multipart-limits.ts pattern. Runtime semantics match the
// original inline parse (positive numeric wins floored, anything else
// falls back to the 512 MiB default) with one fix: a sub-byte value like
// "0.5" used to floor to a 0-byte cap, so every prune evicted the whole
// unprotected cache and previews regenerated forever. Now a value that
// floors below 1 byte is invalid and falls back like any other typo.
// The state makes the fallback visible instead of silent: a typo such as
// MEDIA_PREVIEW_MAX_BYTES=2GB silently restored 512 MiB, and a tiny valid
// cap silently turned the cache into constant eviction + ffmpeg churn.

export const PREVIEW_CACHE_MAX_BYTES_ENV = 'MEDIA_PREVIEW_MAX_BYTES';

export const DEFAULT_PREVIEW_CACHE_MAX_BYTES = 512 * 1024 * 1024;

/** Below this the cache cannot hold even a few proxy/filmstrip derivatives,
 *  so pruning evicts nearly everything and previews keep regenerating. */
export const MIN_RECOMMENDED_PREVIEW_CACHE_BYTES = 16 * 1024 * 1024;

const MAX_SAFE_BYTES = Number.MAX_SAFE_INTEGER;

export interface PreviewCacheLimitResolution {
  readonly envName: string;
  readonly state: 'unset' | 'valid' | 'invalid' | 'clamped';
  /** Cap the preview plugin will actually enforce. */
  readonly effective: number;
  readonly defaultValue: number;
}

export function resolvePreviewCacheMaxBytesEnv(
  raw: string | undefined = process.env[PREVIEW_CACHE_MAX_BYTES_ENV],
): PreviewCacheLimitResolution {
  const base = {
    envName: PREVIEW_CACHE_MAX_BYTES_ENV,
    defaultValue: DEFAULT_PREVIEW_CACHE_MAX_BYTES,
  };
  if (raw === undefined || raw.trim() === '') {
    return { ...base, state: 'unset', effective: DEFAULT_PREVIEW_CACHE_MAX_BYTES };
  }
  const parsed = Math.floor(Number(raw));
  if (!Number.isFinite(parsed) || parsed < 1) {
    return { ...base, state: 'invalid', effective: DEFAULT_PREVIEW_CACHE_MAX_BYTES };
  }
  if (parsed > MAX_SAFE_BYTES) {
    return { ...base, state: 'clamped', effective: MAX_SAFE_BYTES };
  }
  return { ...base, state: 'valid', effective: parsed };
}
