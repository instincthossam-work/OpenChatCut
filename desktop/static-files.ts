// Static hosting with built-in server: vite build product (dist/) + upload assets at runtime (/media/uploads,
// Decoupled from the build-time copy of dist - uploading occurs at runtime and must be read directly uploadDir()).
// The media extension is servedDiskFile(Range/206, required for video seek) in server/media-dir;
// The rest (js/css/html/fonts, etc.) complete MIME simple outflow - ES module is loaded with strict MIME check.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, normalize, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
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

/** Weak validator from size + mtime: enough for revalidation, no hashing. */
function weakEtag(size: number, mtimeMs: number): string {
  return `W/"${size}-${Math.floor(mtimeMs)}"`;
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
  const etag = weakEtag(size, mtimeMs);
  // setHeader (not writeHead) so the media path below keeps these too:
  // serveDiskFile writeHead()s its own headers (incl. the SVG `sandbox`
  // CSP) and Node merges, with writeHead winning any clash. An upstream
  // Cache-Control (API `no-store`) is never overwritten.
  if (!res.hasHeader('Cache-Control')) {
    res.setHeader('Cache-Control', cacheControlForDistFile(relPath));
  }
  if (!res.hasHeader('ETag')) res.setHeader('ETag', etag);
  if (!res.hasHeader('Last-Modified')) {
    res.setHeader('Last-Modified', new Date(mtimeMs).toUTCString());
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
  if (mimeFor(file) !== 'application/octet-stream') {
    await serveDiskFile(req, res, file);
    return true;
  }
  res.writeHead(200, { 'Content-Type': staticMime(file), 'Content-Length': String(size) });
  if (req.method === 'HEAD') { res.end(); return true; }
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
