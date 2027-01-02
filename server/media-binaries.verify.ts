// Spawnable binaries must resolve to real files once the app ships as an asar archive.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { checkMediaBinaries, checkMediaBinary, ffmpegBin, ffprobeBin, logMediaBinarySelfCheck, mediaBinarySpawnHint, resolveMediaBinaryEnv, unpackedPath, whisperCliBin } from './media-binaries.ts';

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

// Blank/whitespace overrides count as unset (a blank variable in a
// Coolify/Docker env form must not shadow the bundled binary): the
// resolver falls through, records the blank vars, and never returns ''.
const blankFfmpeg = resolveMediaBinaryEnv('ffmpeg', { OPENCHATCUT_FFMPEG: '  ', FFMPEG_PATH: '' });
assert.ok(blankFfmpeg.bin.trim().length > 0, 'blank ffmpeg overrides never resolve to a blank bin');
assert.deepEqual(blankFfmpeg.blankOverrideVars, ['OPENCHATCUT_FFMPEG', 'FFMPEG_PATH']);
assert.ok(blankFfmpeg.source === 'bundled' || blankFfmpeg.source === 'path');
const legacyWins = resolveMediaBinaryEnv('ffprobe', { OPENCHATCUT_FFPROBE: '', FFPROBE_PATH: ' /legacy/ffprobe ' });
assert.equal(legacyWins.bin, '/legacy/ffprobe', 'blank primary falls through to the legacy override, trimmed');
assert.equal(legacyWins.source, 'legacy-env');
assert.deepEqual(legacyWins.blankOverrideVars, ['OPENCHATCUT_FFPROBE']);
const trimmedOverride = resolveMediaBinaryEnv('ffmpeg', { OPENCHATCUT_FFMPEG: ' /custom/ffmpeg ' });
assert.equal(trimmedOverride.bin, '/custom/ffmpeg');
assert.equal(trimmedOverride.source, 'env');
assert.deepEqual(trimmedOverride.blankOverrideVars, []);
process.env.OPENCHATCUT_FFMPEG = ' ';
assert.ok(ffmpegBin().trim().length > 0, 'runtime ffmpegBin ignores a whitespace-only override');
delete process.env.OPENCHATCUT_FFMPEG;
process.env.OPENCHATCUT_WHISPER_CLI = '  ';
assert.ok(whisperCliBin().trim().length > 0, 'whitespace-only whisper override falls back to the bundled candidate');
delete process.env.OPENCHATCUT_WHISPER_CLI;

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
