// M3: preview-cache protection is refcounted, so an older derivative job's
// cleanup cannot unprotect a path a newer job for the same key still builds.
import assert from 'node:assert/strict';
import { activePreviewPaths, protectPreviewPath } from './preview-active-paths.ts';
import { selectPreviewEvictions, type PreviewCacheEntry } from './media-preview.ts';

const building = '/cache/clip.mp4.preview-v3-1-1.proxy.mp4';
const other = '/cache/other.mp4.preview-v3-1-1.peaks.json';
const entries: PreviewCacheEntry[] = [
  { path: building, bytes: 600, lastAccessedAt: 1 },
  { path: other, bytes: 600, lastAccessedAt: 2 },
];
const evictions = () => selectPreviewEvictions(entries, 700, activePreviewPaths());

assert.deepEqual(evictions(), [building], 'unprotected: the least recently used entry is evicted first');

const releaseOld = protectPreviewPath(building);
const releaseNew = protectPreviewPath(building);
assert.ok(activePreviewPaths().has(building));
assert.deepEqual(evictions(), [other], 'a protected path is skipped');

releaseOld();
assert.ok(activePreviewPaths().has(building), 'the older job finishing keeps the newer job\'s path protected');
assert.deepEqual(evictions(), [other], 'the newer job\'s in-progress file is not pruned');

releaseOld();
assert.ok(activePreviewPaths().has(building), 'a repeated release of the same acquisition is a no-op');

releaseNew();
assert.equal(activePreviewPaths().has(building), false, 'the last release unprotects the path');
assert.deepEqual(evictions(), [building]);

const releaseServe = protectPreviewPath(other);
releaseServe();
releaseServe();
assert.equal(activePreviewPaths().size, 0, 'no leaked protection after balanced releases');

console.log('preview-active-paths.verify: refcounted preview protection OK');
