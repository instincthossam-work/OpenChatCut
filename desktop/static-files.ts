// Static hosting with built-in server: vite build product (dist/) + upload assets at runtime (/media/uploads,
// Decoupled from the build-time copy of dist - uploading occurs at runtime and must be read directly uploadDir()).
// The media extension is servedDiskFile(Range/206, required for video seek) in server/media-dir;
// The rest (js/css/html/fonts, etc.) complete MIME simple outflow - ES module is loaded with strict MIME check.
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { brotliCompress, constants as zlibConstants, gzip } from 'node:zlib';
import { mimeFor, resolveUploadFile, serveDiskFile } from '../server/media-dir.ts';
import { editorCredentialAuthorized } from '../server/editor-auth.ts';
import type { Middleware } from './mini-connect.ts';

const EXTRA_MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8', js: 'text/javascript', mjs: 'text/javascript',
  css: 'text/css', ico: 'image/x-icon', map: 'application/json',
  woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  wasm: 'application/wasm', cube: 'text/plain; charset=utf-8', webmanifest: 'application/manifest+json',
};

export function staticMime(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  return EXTRA_MIME[ext] ?? mimeFor(name);
}

// --- cache policy for the built dist/ ---------------------------------------
//
// The policy lives here, in the layer that actually serves dist/ files,
// not in the access gate: the gate runs before routing and cannot know
// whether a response will be a file, an API answer, or a 401/429
// challenge — and challenges/API answers must never be cached as assets
// (they carry their own `no-store`, set by the gate/plugins, and never
// reach this middleware). Everything below applies only to a successful
// (200/206/304) file response from distStaticMiddleware, and only when
// no upstream handler already set Cache-Control.
//
// - Vite-hashed assets (`assets/<name>-<8-char content hash>.<ext>`):
//   the URL changes whenever the content does, so a year + immutable is
//   safe and skips revalidation entirely. Restricted to `assets/` so a
//   public/ file that merely looks hashed is never pinned for a year.
// - HTML (index.html and the SPA fallback that serves it): `no-cache`
//   — stored, but revalidated on every load, so a redeploy is picked up
//   immediately while an unchanged shell answers 304 via the ETag
//   below. `no-store` would also work but forfeits the cheap 304; the
//   shell contains no secrets (it is the same bytes for every visitor,
//   and the password gate still runs before it is served).
// - Everything else with a stable name (favicon.svg, icons.svg,
//   openchatcut-icon.png, fonts/, mediapipe/, models/, templates/, …):
//   these can change in place on a redeploy, so one hour bounds the
//   staleness and ETag/Last-Modified revalidation after that is a 304
//   when nothing changed. There is no service worker or web manifest
//   in the build today; if one appears it lands here (1h), which is
//   conservative enough for a manifest — a service worker script
//   should be revisited explicitly before shipping one.
export const HASHED_ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable';
export const HTML_CACHE_CONTROL = 'no-cache';
export const STATIC_FILE_CACHE_CONTROL = 'public, max-age=3600';

// Vite's default content hash is 8 chars of [A-Za-z0-9_-] before the
// extension (verified against the real dist/assets listing: every file
// matches). `{8,}` tolerates a longer hash if the build config changes.
const HASHED_ASSET_NAME = /-[A-Za-z0-9_-]{8,}\.[^./]+$/;

/** Cache-Control for a dist/-relative path (forward slashes, no leading /). */
export function cacheControlForDistFile(relPath: string): string {
  const rel = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (rel.startsWith('assets/') && HASHED_ASSET_NAME.test(rel)) {
    return HASHED_ASSET_CACHE_CONTROL;
  }
  if (/\.html?$/i.test(rel)) return HTML_CACHE_CONTROL;
  return STATIC_FILE_CACHE_CONTROL;
}

// --- Brotli/Gzip compression for the direct dist/ path ---------------------
//
// Scope is deliberately narrow: only files served by the direct path in
// sendFile below (the ones mimeFor() reports as application/octet-stream —
// html/js/css/wasm/fonts/…), because that path always sends the whole file
// and can therefore swap in a compressed copy. Everything mimeFor() knows
// (svg/json/png/txt/media) is delegated to serveDiskFile, which owns
// Range/206 seek semantics, and uploadsMiddleware serves user media the
// same way — neither is touched here, so an SVG or JSON in dist/ is NOT
// compressed by this change (documented exclusion, not an oversight).
// The win is large: dist/ ships ~66MB of WASM and a 4.3MB editor bundle;
// measured on the real build, Brotli q5 takes the editor JS to ~22% and
// a 14MB WASM to ~20% of the original, gzip -6 to ~26%/~26%.
//
// Rules: negotiate from Accept-Encoding (q-values, br wins ties, q=0 is a
// refusal, `*` covers unlisted codings, absent header or everything
// refused → identity, never 406); never compress a Range request, a
// response an upstream handler already encoded, or a file under 1KiB
// (header overhead eats the gain); if compression fails or does not
// shrink the file, serve identity. Each encoding is a distinct variant:
// its ETag carries a -br/-gzip suffix inside the weak tag, so a 304 only
// ever matches the variant actually negotiated, and compressible files
// always answer `Vary: Accept-Encoding` (identity and 304 included) so
// shared caches key the variants apart. Cache-Control/Last-Modified are
// exactly the cache policy above — compression changes the bytes, not
// how long they may be kept.
//
// Compressed copies are cached in memory (LRU, 64MiB total) keyed by
// path+size+mtime+encoding, so a redeploy (new hash name, or new
// size/mtime) can never serve a stale variant, and concurrent first
// requests for the same file share one compression. A variant larger
// than the whole cache is served but not pinned. Buffering the file is
// required to know the compressed length (HEAD must match GET) and to
// fall back to identity when compression does not shrink it; the
// largest dist/ file today is a ~28MB WASM, so peak extra memory per
// in-flight compression is roughly file + compressed copy.
export type DistContentEncoding = 'br' | 'gzip' | 'identity';

export const COMPRESSIBLE_MIN_BYTES = 1024;
export const COMPRESSED_CACHE_MAX_BYTES = 64 * 1024 * 1024;

// Text-like and WASM/font formats that actually shrink. woff/woff2 are
// already compressed and ico is tiny/binary — excluded on purpose.
const COMPRESSIBLE_EXTENSIONS = new Set([
  'html', 'js', 'mjs', 'css', 'map', 'cube', 'webmanifest', 'wasm', 'ttf', 'otf',
]);

/** True when a dist/ file name is a candidate for Brotli/Gzip. */
export function isCompressibleDistFile(name: string): boolean {
  const dot = name.lastIndexOf('.');
  if (dot < 0) return false;
  return COMPRESSIBLE_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}

/**
 * Pick the response encoding for an Accept-Encoding header value.
 * Highest q wins, br breaks ties against gzip, q=0 refuses a coding,
 * `*` supplies the q for unlisted codings, and an explicitly listed
 * identity only wins when its q is strictly higher than both compressed
 * options. Absent/empty header, unknown codings only, or everything
 * refused all mean identity — this server never answers 406 for a
 * static file. First occurrence of a coding wins; malformed q counts
 * as a refusal of that entry.
 */
export function negotiateContentEncoding(
  header: string | string[] | undefined,
): DistContentEncoding {
  if (header === undefined) return 'identity';
  const value = Array.isArray(header) ? header.join(',') : header;
  const qByCoding = new Map<string, number>();
  for (const entry of value.split(',')) {
    const [rawCoding, ...params] = entry.split(';');
    const coding = rawCoding.trim().toLowerCase();
    if (!coding || qByCoding.has(coding)) continue;
    let q = 1;
    for (const param of params) {
      const eq = param.indexOf('=');
      if (eq < 0 || param.slice(0, eq).trim().toLowerCase() !== 'q') continue;
      const parsed = Number(param.slice(eq + 1).trim());
      q = Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0;
    }
    qByCoding.set(coding, q);
  }
  const wildcard = qByCoding.get('*');
  const qFor = (coding: string): number => qByCoding.get(coding) ?? wildcard ?? 0;
  const brQ = qFor('br');
  const gzipQ = qFor('gzip');
  const best: DistContentEncoding = brQ >= gzipQ ? 'br' : 'gzip';
  const bestQ = Math.max(brQ, gzipQ);
  if (bestQ <= 0) return 'identity';
  const identityQ = qByCoding.get('identity');
  if (identityQ !== undefined && identityQ > bestQ) return 'identity';
  return best;
}

/**
 * LRU cache of compressed variants (Buffer), including negative entries
 * (null = compression did not shrink the file, a deterministic outcome
 * for a given path+size+mtime, cached at zero bytes so incompressible
 * files are not recompressed per request; transient read/compress
 * errors are never cached). Concurrent computations of one key share a
 * single promise. Eviction is least-recently-used by total bytes.
 */
export class CompressedVariantCache {
  private readonly entries = new Map<string, Buffer | null>();
  private readonly inflight = new Map<string, Promise<Buffer | null>>();
  private readonly maxBytes: number;
  private totalBytes = 0;

  constructor(maxBytes: number = COMPRESSED_CACHE_MAX_BYTES) {
    this.maxBytes = maxBytes;
  }

  get bytes(): number { return this.totalBytes; }
  get size(): number { return this.entries.size; }

  async getOrCompute(
    key: string,
    compute: () => Promise<Buffer | null>,
  ): Promise<Buffer | null> {
    if (this.entries.has(key)) {
      const value = this.entries.get(key) ?? null;
      this.entries.delete(key);
      this.entries.set(key, value); // mark most-recently-used
      return value;
    }
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const promise = (async () => {
      const value = await compute();
      this.store(key, value);
      return value;
    })();
    this.inflight.set(key, promise);
    try {
      return await promise;
    } finally {
      if (this.inflight.get(key) === promise) this.inflight.delete(key);
    }
  }

  private store(key: string, value: Buffer | null): void {
    const bytes = value?.length ?? 0;
    if (bytes > this.maxBytes) return; // serve it, do not pin it
    const existing = this.entries.get(key);
    if (existing !== undefined) this.totalBytes -= existing?.length ?? 0;
    this.entries.set(key, value);
    this.totalBytes += bytes;
    while (this.totalBytes > this.maxBytes) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      const evicted = this.entries.get(oldest);
      this.entries.delete(oldest);
      this.totalBytes -= evicted?.length ?? 0;
    }
  }
}

const compressedVariants = new CompressedVariantCache();

const brotliCompressAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

/** Compressed copy of a dist/ file, or null when identity should be served. */
async function compressedVariant(
  file: string,
  size: number,
  mtimeMs: number,
  encoding: 'br' | 'gzip',
): Promise<Buffer | null> {
  const key = `${file}\0${size}\0${Math.floor(mtimeMs)}\0${encoding}`;
  return compressedVariants.getOrCompute(key, async () => {
    const raw = await readFile(file);
    const compressed = encoding === 'br'
      ? await brotliCompressAsync(raw, {
        params: {
          [zlibConstants.BROTLI_PARAM_QUALITY]: 5,
          [zlibConstants.BROTLI_PARAM_SIZE_HINT]: raw.length,
        },
      })
      : await gzipAsync(raw, { level: 6 });
    return compressed.length < raw.length ? compressed : null;
  });
}

/** Append Accept-Encoding to Vary without clobbering an upstream value. */
function appendVaryAcceptEncoding(res: ServerResponse): void {
  const existing = res.getHeader('Vary');
  if (existing === undefined) {
    res.setHeader('Vary', 'Accept-Encoding');
    return;
  }
  const value = Array.isArray(existing) ? existing.join(', ') : String(existing);
  const tokens = value.split(',').map((token) => token.trim().toLowerCase());
  if (!tokens.includes('accept-encoding') && !tokens.includes('*')) {
    res.setHeader('Vary', `${value}, Accept-Encoding`);
  }
}

/**
 * Weak validator from size + mtime: enough for revalidation, no hashing.
 * A compressed variant gets its encoding as a suffix inside the tag, so
 * identity/br/gzip of the same file are three different validators and
 * a conditional request can only 304 against its own variant.
 */
function weakEtag(size: number, mtimeMs: number, encoding: DistContentEncoding = 'identity'): string {
  const suffix = encoding === 'identity' ? '' : `-${encoding}`;
  return `W/"${size}-${Math.floor(mtimeMs)}${suffix}"`;
}

function etagMatches(header: string | string[] | undefined, etag: string): boolean {
  if (typeof header !== 'string') return false;
  const bare = etag.replace(/^W\//, '');
  return header.split(',').some((candidate) => {
    const value = candidate.trim();
    return value === '*' || value.replace(/^W\//, '') === bare;
  });
}

async function sendFile(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  relPath: string,
): Promise<boolean> {
  let size: number;
  let mtimeMs: number;
  try {
    const info = await stat(file);
    if (!info.isFile()) return false;
    size = info.size;
    mtimeMs = info.mtimeMs;
  } catch {
    return false;
  }
  // Compression applies only to the direct path (see the compression
  // section above): files mimeFor() knows go to serveDiskFile untouched,
  // with the plain identity ETag and no Vary, exactly as before. The
  // variant is resolved before the conditional check below so the ETag
  // (and any 304) always describes the bytes this request would get —
  // including the identity fallback when compression fails or does not
  // shrink the file. A first conditional request for a variant pays one
  // compression; the LRU cache makes every later one cheap.
  const direct = mimeFor(file) === 'application/octet-stream';
  let encoding: DistContentEncoding = 'identity';
  let compressedBody: Buffer | null = null;
  if (direct && isCompressibleDistFile(file)) {
    appendVaryAcceptEncoding(res);
    if (!req.headers.range && !res.hasHeader('Content-Encoding') && size >= COMPRESSIBLE_MIN_BYTES) {
      const negotiated = negotiateContentEncoding(req.headers['accept-encoding']);
      if (negotiated !== 'identity') {
        try {
          compressedBody = await compressedVariant(file, size, mtimeMs, negotiated);
        } catch {
          compressedBody = null; // unreadable mid-deploy etc. → identity below
        }
        if (compressedBody) encoding = negotiated;
      }
    }
  }
  const etag = weakEtag(size, mtimeMs, encoding);
  // setHeader (not writeHead) so the media path below keeps these too:
  // serveDiskFile writeHead()s its own headers (incl. the SVG `sandbox`
  // CSP) and Node merges, with writeHead winning any clash. An upstream
  // Cache-Control (API `no-store`) is never overwritten. Content-Encoding
  // is set the same way so a 304 carries the variant it validated.
  if (!res.hasHeader('Cache-Control')) {
    res.setHeader('Cache-Control', cacheControlForDistFile(relPath));
  }
  if (!res.hasHeader('ETag')) res.setHeader('ETag', etag);
  if (!res.hasHeader('Last-Modified')) {
    res.setHeader('Last-Modified', new Date(mtimeMs).toUTCString());
  }
  if (encoding !== 'identity' && !res.hasHeader('Content-Encoding')) {
    res.setHeader('Content-Encoding', encoding);
  }
  // Conditional request: answer 304 instead of resending the body.
  // Skipped when Range is present (serveDiskFile owns 206 semantics;
  // If-Range is not honoured today, same as before this change).
  if (!req.headers.range) {
    const ifNoneMatch = req.headers['if-none-match'];
    const ifModifiedSince = req.headers['if-modified-since'];
    const notModified = ifNoneMatch !== undefined
      ? etagMatches(ifNoneMatch, etag)
      : typeof ifModifiedSince === 'string'
        && Math.floor(mtimeMs / 1000) <= Math.floor(Date.parse(ifModifiedSince) / 1000);
    if (notModified) {
      res.writeHead(304);
      res.end();
      return true;
    }
  }
  // The media class extension is handed over to serveDiskFile (its MIME table has been covered and has Range support)
  if (!direct) {
    await serveDiskFile(req, res, file);
    return true;
  }
  // HEAD answers with the exact headers GET would (compressed length
  // included) and no body. A Range header on this path keeps its
  // pre-existing meaning — ignored, whole file — but identity-encoded,
  // since a byte range of a compressed stream is not what was asked for.
  res.writeHead(200, {
    'Content-Type': staticMime(file),
    'Content-Length': String(compressedBody ? compressedBody.length : size),
  });
  if (req.method === 'HEAD') { res.end(); return true; }
  if (compressedBody) { res.end(compressedBody); return true; }
  await pipeline(createReadStream(file), res);
  return true;
}

/** /media/uploads/<name> → uploadDir() direct reading (cannot find next(), fall back to the build copy of dist).
 *  Gated on the same loopback + local-Host shape the vite-side route uses:
 *  without it a rebound DNS name could read the whole media library. Origin is
 *  not required — media elements (video/img) send none. */
export function uploadsMiddleware(): Middleware {
  return async (req, res, next) => {
    if (!editorCredentialAuthorized(req, false)) {
      res.statusCode = 403;
      res.end('local editor request required');
      return;
    }
    const name = decodeURIComponent((req.url ?? '/').split('?')[0].replace(/^\/+/, ''));
    const file = resolveUploadFile(name);
    if (!file) { next(); return; }
    await serveDiskFile(req, res, file);
  };
}

/** dist/ Static cover: path traversal rejected; miss and like page path → index.html (hash routing). */
export function distStaticMiddleware(distDir: string): Middleware {
  const root = normalize(distDir);
  return async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { next(); return; }
    const rawPath = decodeURIComponent((req.url ?? '/').split('?')[0]);
    const rel = rawPath === '/' ? 'index.html' : rawPath.replace(/^\/+/, '');
    const file = normalize(join(root, rel));
    if (file !== root && !file.startsWith(root + sep)) { next(); return; }  // time travel
    if (await sendFile(req, res, file, rel)) return;
    // SPA backs up: the path without extension returns to index.html; the rest is handed over to 404.
    // Cache policy follows the file actually served (index.html → no-cache),
    // never the requested route.
    if (!/\.[a-z0-9]+$/i.test(rel)
      && await sendFile(req, res, join(root, 'index.html'), 'index.html')) return;
    next();
  };
}
