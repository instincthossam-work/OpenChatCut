// Spawnable binaries must resolve to real files once the app ships as an asar archive.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { checkMediaBinaries, checkMediaBinary, ffmpegBin, ffprobeBin, logMediaBinarySelfCheck, mediaBinarySpawnHint, unpackedPath } from './media-binaries.ts';

const root = mkdtempSync(join(tmpdir(), 'media-binaries-'));
try {
  const archived = join(root, 'Resources', 'app.asar', 'node_modules', 'ffmpeg-static', 'ffmpeg');
  const twin = join(root, 'Resources', 'app.asar.unpacked', 'node_modules', 'ffmpeg-static', 'ffmpeg');
  assert.equal(unpackedPath(archived), archived, 'without an unpacked twin the path is left alone');
  mkdirSync(join(root, 'Resources', 'app.asar.unpacked', 'node_modules', 'ffmpeg-static'), { recursive: true });
  writeFileSync(twin, 'binary');
  assert.equal(unpackedPath(archived), twin, 'a path inside app.asar is rewritten to its app.asar.unpacked twin');
  const plain = join(root, 'dev', 'node_modules', 'ffmpeg-static', 'ffmpeg');
  assert.equal(unpackedPath(plain), plain, 'dev paths are untouched');
  const lookalike = join(root, 'my-app.asar-notes', 'ffmpeg');
  assert.equal(unpackedPath(lookalike), lookalike, `only a full ${sep}app.asar${sep} segment counts`);
} finally {
  rmSync(root, { recursive: true, force: true });
}

// The resolved dev binaries are real files that can be spawned (an explicit override wins).
assert.ok(!ffmpegBin().includes(`${sep}app.asar${sep}`));
assert.ok(!ffprobeBin().includes(`${sep}app.asar${sep}`));
process.env.OPENCHATCUT_FFPROBE = '/custom/ffprobe';
assert.equal(ffprobeBin(), '/custom/ffprobe');
delete process.env.OPENCHATCUT_FFPROBE;

// Startup spawnability self-check: resolved binaries actually run -version.
// A machine without ffmpeg/ffprobe installed (and no bundled binary) skips
// this section with a clear message instead of failing the whole gate; CI
// installs ffmpeg, so there the spawn assertions below always execute.
const checks = await checkMediaBinaries();
assert.equal(checks.length, 2);
for (const check of checks) {
  if (!check.ok) {
    console.warn(`media-binaries.verify: SKIPPED spawn check for ${check.name} (${check.bin}) — binary absent or not runnable on this machine. ${check.hint ?? check.error ?? ''}`);
    continue;
  }
  assert.match(check.version ?? '', new RegExp(check.name, 'i'));
}

// Broken binaries resolve (never reject) with an actionable hint.
const scratch = mkdtempSync(join(tmpdir(), 'media-binaries-spawn-'));
const missing = await checkMediaBinary('ffprobe', join(scratch, 'no-such-ffprobe'));
assert.equal(missing.ok, false);
assert.match(missing.hint ?? '', /OPENCHATCUT_FFPROBE/);
assert.match(missing.hint ?? '', /reinstall|PATH/);
const notExecutable = join(scratch, 'ffprobe-not-executable');
writeFileSync(notExecutable, 'not a binary', { mode: 0o644 });
const eacces = await checkMediaBinary('ffprobe', notExecutable);
assert.equal(eacces.ok, false, 'a non-executable file must fail the spawn check');
assert.ok((eacces.hint ?? '').includes('ffprobe cannot run'));

// Cached startup logger: warns/logs, never throws, returns both checks.
const lines: string[] = [];
const logged = await logMediaBinarySelfCheck({ log: (m: string) => lines.push(m), warn: (m: string) => lines.push(m) });
assert.equal(logged.length, 2);
assert.ok(lines.some((line) => line.includes('ffmpeg')), 'startup check logs ffmpeg status');

// Import-path spawn failures gain the actionable hint; unrelated errors do not.
assert.match(mediaBinarySpawnHint('spawn /x/ffprobe EACCES'), /OPENCHATCUT_FFPROBE/);
assert.equal(mediaBinarySpawnHint('some other failure'), '');

rmSync(scratch, { recursive: true, force: true });
console.log('media-binaries checks passed (asar twin rewrite, overrides, spawnability self-check)');
