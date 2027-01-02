// Server preflight collector: good server config is clean, each broken
// knob reports the right status, secrets never leak into messages, and a
// bad data-dir config is an error check instead of a crash. Binaries,
// libass and statfs are faked; filesystem cases use real temp dirs.
// npx tsx server/server-preflight.verify.ts
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  collectServerPreflight,
  type PreflightStatus,
  type ServerPreflightOptions,
  type ServerPreflightResult,
} from './server-preflight.ts';
import type { MediaBinaryCheck } from './media-binaries.ts';
import { resolveFfmpegThreadsEnv } from './media-process.ts';

const root = await mkdtemp(join(tmpdir(), 'openchatcut-preflight-verify-'));
const homeDir = join(root, 'home');
const cwd = join(root, 'app');
const dataDir = join(root, 'data');
const distDir = join(cwd, 'dist');
await mkdir(homeDir, { recursive: true });
await mkdir(distDir, { recursive: true });
await mkdir(dataDir, { recursive: true });
await mkdir(join(dataDir, 'home'), { recursive: true });
await writeFile(join(distDir, 'index.html'), '<!doctype html><title>test</title>');

const FAKE_PASSWORD = 'distinctive-fake-password-0123456789';
const FAKE_TOKEN = 'distinctive-fake-mcp-token-abcdef';

const okBinary = async (name: 'ffmpeg' | 'ffprobe', bin: string): Promise<MediaBinaryCheck> => ({
  name, bin, ok: true, version: `${name} version 7.0-test`,
});
const bigDisk = async () => ({ bavail: 10 * 1024 * 1024, bsize: 1024 }); // 10 GiB

// A real file standing in as the configured label font, so the good
// config's font-file check is ok on any host (no dependence on which
// system fonts happen to be installed).
const fakeFont = join(root, 'fake-font.ttf');
await writeFile(fakeFont, 'not a real font, existence is what matters');

// A real file standing in as the bundled whisper-cli, injected through
// whisperCliCandidates so the whisper-cli check is deterministic whether
// or not this host has the real bundled binary synced.
const fakeWhisperCli = join(root, 'bundled-whisper-cli');
await writeFile(fakeWhisperCli, '#!/bin/sh\n');
await chmod(fakeWhisperCli, 0o755);

const goodEnv: Record<string, string> = {
  OPENCHATCUT_HOST: '0.0.0.0',
  OPENCHATCUT_PORT: '5199',
  OPENCHATCUT_ACCESS_PASSWORD: FAKE_PASSWORD,
  OPENCHATCUT_EDITOR_URL: 'https://cut.example.com',
  OPENCHATCUT_DATA_DIR: dataDir,
  HOME: join(dataDir, 'home'),
  OPENCHATCUT_KEYSTORE_PATH: join(dataDir, 'settings.env'),
  OPENCHATCUT_RENDER_CONCURRENCY: '2',
  OPENCHATCUT_MAX_ACTIVE_EXPORTS: '1',
  UPLOAD_MAX_BYTES: '2147483648',
  OPENCHATCUT_FONT_FILE: fakeFont,
  OPENCHATCUT_MCP_TOKEN: FAKE_TOKEN,
};

function collect(overrides: ServerPreflightOptions = {}): Promise<ServerPreflightResult> {
  return collectServerPreflight({
    env: goodEnv,
    cwd,
    homeDir,
    checkBinary: okBinary,
    checkLibass: async () => true,
    statfsFn: bigDisk,
    whisperCliCandidates: [fakeWhisperCli],
    ...overrides,
  });
}

function statusOf(result: ServerPreflightResult, id: string): PreflightStatus {
  const found = result.checks.find((entry) => entry.id === id);
  assert.ok(found, `check ${id} exists`);
  return found.status;
}

function messageOf(result: ServerPreflightResult, id: string): string {
  const found = result.checks.find((entry) => entry.id === id);
  assert.ok(found, `check ${id} exists`);
  return found.message;
}

function envWith(patch: Record<string, string | undefined>): Record<string, string> {
  const env = { ...goodEnv };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

try {
  // --- good server config: no errors, no warnings, secrets absent --------
  const good = await collect();
  assert.equal(good.summary.error, 0, 'good config has no errors');
  assert.equal(good.summary.warn, 0, 'good config has no warnings');
  assert.equal(
    good.summary.ok + good.summary.warn + good.summary.error + good.summary.info,
    good.summary.total,
    'summary counts add up',
  );
  assert.equal(good.summary.total, good.checks.length);
  const goodJson = JSON.stringify(good);
  assert.ok(!goodJson.includes(FAKE_PASSWORD), 'password value never appears in output');
  assert.ok(!goodJson.includes(FAKE_TOKEN), 'MCP token value never appears in output');
  assert.equal(good.summary.total, 41, 'forty-one preflight checks');
  assert.equal(statusOf(good, 'access-password'), 'ok');
  assert.equal(statusOf(good, 'mcp-token'), 'info', 'pinned token is info, value hidden');

  // --- local defaults: no errors, password/editor-url are info ------------
  const local = await collect({ env: {} });
  assert.equal(local.summary.error, 0, 'local defaults have no errors');
  assert.equal(statusOf(local, 'bind-host'), 'ok');
  assert.equal(statusOf(local, 'bind-port'), 'info');
  assert.equal(statusOf(local, 'access-password'), 'info');
  assert.equal(statusOf(local, 'editor-url'), 'info');
  assert.equal(statusOf(local, 'keystore'), 'info', 'local keystore outside data dir is fine');
  assert.equal(statusOf(local, 'mcp-token'), 'info', 'generated token is info');

  // --- bind / password ------------------------------------------------------
  const noPassword = await collect({ env: envWith({ OPENCHATCUT_ACCESS_PASSWORD: undefined }) });
  assert.equal(statusOf(noPassword, 'access-password'), 'error',
    'non-loopback bind without password is an error (server refuses to start)');
  assert.ok(noPassword.summary.error >= 1);

  const shortPassword = 'short-secret-1';
  const short = await collect({ env: envWith({ OPENCHATCUT_ACCESS_PASSWORD: shortPassword }) });
  assert.equal(statusOf(short, 'access-password'), 'warn', 'short password warns');
  assert.ok(!JSON.stringify(short).includes(shortPassword), 'short password value hidden too');

  // --- access user --------------------------------------------------------------
  // goodEnv leaves OPENCHATCUT_ACCESS_USER unset: info, default named.
  assert.equal(statusOf(good, 'access-user'), 'info', 'unset access user is info');
  assert.ok(messageOf(good, 'access-user').includes('openchatcut'),
    'default access user named when unset');
  assert.equal(statusOf(local, 'access-user'), 'info', 'local defaults: access user info');

  const namedUser = 'distinctive-access-user';
  const userOk = await collect({ env: envWith({ OPENCHATCUT_ACCESS_USER: namedUser }) });
  assert.equal(statusOf(userOk, 'access-user'), 'ok', 'valid access user + password is ok');
  assert.ok(!JSON.stringify(userOk).includes(namedUser), 'configured user name never echoed');
  assert.equal(userOk.summary.warn, 0, 'valid access user adds no warning');
  assert.equal(userOk.summary.error, 0, 'valid access user adds no error');

  const userNoPassword = await collect({
    env: envWith({
      OPENCHATCUT_ACCESS_USER: namedUser,
      OPENCHATCUT_ACCESS_PASSWORD: undefined,
      OPENCHATCUT_HOST: '127.0.0.1',
    }),
  });
  assert.equal(statusOf(userNoPassword, 'access-user'), 'warn',
    'valid access user without a password warns (silently ignored until one is set)');
  assert.ok(!JSON.stringify(userNoPassword).includes(namedUser),
    'ignored user name never echoed either');

  const colonUser = 'distinctive:user';
  const colonResult = await collect({ env: envWith({ OPENCHATCUT_ACCESS_USER: colonUser }) });
  assert.equal(statusOf(colonResult, 'access-user'), 'error',
    'colon in access user is an error (login impossible: Basic splits at first colon)');
  assert.ok(colonResult.summary.error >= 1, 'colon user fails server:check');
  assert.ok(!JSON.stringify(colonResult).includes(colonUser), 'invalid user name never echoed');

  const controlUser = 'distinctive\u0007user';
  const controlResult = await collect({ env: envWith({ OPENCHATCUT_ACCESS_USER: controlUser }) });
  assert.equal(statusOf(controlResult, 'access-user'), 'error',
    'control character in access user is an error');
  assert.ok(!JSON.stringify(controlResult).includes(controlUser),
    'control-char user name never echoed');

  const blankUser = await collect({ env: envWith({ OPENCHATCUT_ACCESS_USER: '   ' }) });
  assert.equal(statusOf(blankUser, 'access-user'), 'info', 'blank access user counts as unset');

  for (const badPort of ['0', '65536', 'abc', '51.99', '-1']) {
    const result = await collect({ env: envWith({ OPENCHATCUT_PORT: badPort }) });
    assert.equal(statusOf(result, 'bind-port'), 'error', `port ${badPort} is an error`);
  }
  const badHost = await collect({ env: envWith({ OPENCHATCUT_HOST: 'http://0.0.0.0' }) });
  assert.equal(statusOf(badHost, 'bind-host'), 'error', 'URL-shaped host is an error');

  // --- editor URL -------------------------------------------------------------
  for (const badUrl of ['not-a-url', 'ftp://cut.example.com', 'https://cut.example.com/app',
    'https://cut.example.com/?x=1', 'https://cut.example.com/#frag']) {
    const result = await collect({ env: envWith({ OPENCHATCUT_EDITOR_URL: badUrl }) });
    assert.equal(statusOf(result, 'editor-url'), 'error', `editor URL ${badUrl} is an error`);
  }
  const credentialUrl = await collect({
    env: envWith({ OPENCHATCUT_EDITOR_URL: 'https://user:distinctive-url-secret@cut.example.com' }),
  });
  assert.equal(statusOf(credentialUrl, 'editor-url'), 'error', 'credentials in editor URL are an error');
  assert.ok(!JSON.stringify(credentialUrl).includes('distinctive-url-secret'),
    'editor URL credentials never echoed');

  const httpPublic = await collect({ env: envWith({ OPENCHATCUT_EDITOR_URL: 'http://cut.example.com' }) });
  assert.equal(statusOf(httpPublic, 'editor-url'), 'warn', 'plain http on a public host warns');
  const httpLocal = await collect({ env: envWith({ OPENCHATCUT_EDITOR_URL: 'http://localhost:5199' }) });
  assert.equal(statusOf(httpLocal, 'editor-url'), 'ok', 'http on localhost is fine');
  const trailingSlash = await collect({ env: envWith({ OPENCHATCUT_EDITOR_URL: 'https://cut.example.com/' }) });
  assert.equal(statusOf(trailingSlash, 'editor-url'), 'ok', 'bare origin with / is fine');

  const missingUrlServer = await collect({ env: envWith({ OPENCHATCUT_EDITOR_URL: undefined }) });
  assert.equal(statusOf(missingUrlServer, 'editor-url'), 'warn',
    'missing editor URL in server mode warns (writes would 403)');

  // --- data dir -----------------------------------------------------------------
  const relative = await collect({ env: envWith({ OPENCHATCUT_DATA_DIR: 'relative/data' }) });
  assert.equal(statusOf(relative, 'data-dir'), 'error', 'relative data dir is an error, not a crash');
  assert.equal(statusOf(relative, 'disk-space'), 'info', 'disk check skipped when profile is broken');
  assert.equal(statusOf(relative, 'keystore'), 'info', 'keystore check skipped when profile is broken');

  const missingData = await collect({
    env: envWith({
      OPENCHATCUT_DATA_DIR: join(root, 'not-yet', 'data'),
      OPENCHATCUT_KEYSTORE_PATH: join(root, 'not-yet', 'data', 'settings.env'),
    }),
  });
  assert.equal(statusOf(missingData, 'data-dir'), 'warn',
    'missing data dir under a writable ancestor warns (created on first start)');

  // A regular file as a path component: unwritable even when tests run as
  // root (chmod would not stop root, ENOTDIR stops everyone).
  const blockerFile = join(root, 'blocker');
  await writeFile(blockerFile, 'not a directory');
  const blocked = await collect({
    env: envWith({ OPENCHATCUT_DATA_DIR: join(blockerFile, 'data') }),
  });
  assert.equal(statusOf(blocked, 'data-dir'), 'error', 'file in the data-dir path is an error');

  const dataIsFile = await collect({ env: envWith({ OPENCHATCUT_DATA_DIR: blockerFile }) });
  assert.equal(statusOf(dataIsFile, 'data-dir'), 'error', 'data dir that is a file is an error');

  // --- disk thresholds (injected statfs) -----------------------------------------
  const tinyDisk = await collect({ statfsFn: async () => ({ bavail: 100 * 1024, bsize: 1024 }) });
  assert.equal(statusOf(tinyDisk, 'disk-space'), 'error', 'under 500 MB free is an error');
  const lowDisk = await collect({ statfsFn: async () => ({ bavail: 1024 * 1024, bsize: 1024 }) });
  assert.equal(statusOf(lowDisk, 'disk-space'), 'warn', 'under 2 GB free warns');
  const unknownDisk = await collect({
    statfsFn: async () => { throw new Error('statfs boom'); },
  });
  assert.equal(statusOf(unknownDisk, 'disk-space'), 'warn', 'statfs failure warns, never crashes');

  // --- keystore ---------------------------------------------------------------------
  const keystoreOutside = await collect({
    env: envWith({ OPENCHATCUT_KEYSTORE_PATH: join(cwd, '.env.local') }),
  });
  assert.equal(statusOf(keystoreOutside, 'keystore'), 'warn',
    'keystore outside the data volume warns in server mode (lost on redeploy)');
  assert.equal(statusOf(good, 'keystore'), 'ok', 'keystore inside the data dir is ok');

  // --- persistence-path overrides ---------------------------------------------------
  // Unset defaults live inside the data dir (info); a configured path
  // outside the persistent volume, relative, blank, or of the wrong type
  // warns (silent container-ephemeral loss / legacy file never found),
  // never errors. goodEnv leaves both unset.
  assert.equal(statusOf(good, 'generation-job-store'), 'info', 'unset generation store is info');
  assert.ok(messageOf(good, 'generation-job-store').includes(join(dataDir, 'generation-operations-v1.json')),
    'default generation store inside the data dir shown');
  assert.equal(statusOf(good, 'project-store-auth-dir'), 'info', 'unset auth dir is info');
  assert.ok(messageOf(good, 'project-store-auth-dir').includes(join(dataDir, 'project-store-auth-v1')),
    'default auth dir inside the data dir shown');
  assert.ok(
    good.checks.findIndex((entry) => entry.id === 'keystore')
      < good.checks.findIndex((entry) => entry.id === 'generation-job-store'),
    'generation-job-store runs after keystore');
  assert.ok(
    good.checks.findIndex((entry) => entry.id === 'project-store-auth-dir')
      < good.checks.findIndex((entry) => entry.id === 'dist'),
    'project-store-auth-dir runs before dist');
  assert.equal(statusOf(local, 'generation-job-store'), 'info', 'local defaults: generation store info');
  assert.equal(statusOf(local, 'project-store-auth-dir'), 'info', 'local defaults: auth dir info');
  assert.equal(statusOf(relative, 'generation-job-store'), 'info',
    'generation store skipped when profile is broken');
  assert.equal(statusOf(relative, 'project-store-auth-dir'), 'info',
    'auth dir skipped when profile is broken');

  const generationInside = await collect({
    env: envWith({ OPENCHATCUT_GENERATION_JOB_STORE: join(dataDir, 'legacy-jobs.json') }),
  });
  assert.equal(statusOf(generationInside, 'generation-job-store'), 'ok',
    'configured generation store inside the data dir is ok (missing file = no legacy jobs)');
  assert.equal(generationInside.summary.warn, 0, 'valid generation store adds no warning');

  const generationOutside = await collect({
    env: envWith({ OPENCHATCUT_GENERATION_JOB_STORE: join(cwd, 'legacy-jobs.json') }),
  });
  assert.equal(statusOf(generationOutside, 'generation-job-store'), 'warn',
    'generation store outside the data volume warns in server mode (ephemeral)');
  assert.ok(messageOf(generationOutside, 'generation-job-store').includes('OPENCHATCUT_GENERATION_JOB_STORE'),
    'outside warn names the variable');
  assert.ok(messageOf(generationOutside, 'generation-job-store').includes('SQLite'),
    'outside warn clarifies current jobs live in SQLite');

  const generationOutsideLocal = await collect({
    env: {
      OPENCHATCUT_DATA_DIR: dataDir,
      OPENCHATCUT_GENERATION_JOB_STORE: join(cwd, 'legacy-jobs.json'),
    },
  });
  assert.equal(statusOf(generationOutsideLocal, 'generation-job-store'), 'ok',
    'generation store outside the data dir is fine locally (no container to lose it)');

  for (const blank of ['', '   ']) {
    const result = await collect({ env: envWith({ OPENCHATCUT_GENERATION_JOB_STORE: blank }) });
    assert.equal(statusOf(result, 'generation-job-store'), 'warn',
      `blank generation store ${JSON.stringify(blank)} warns (verbatim empty path)`);
  }
  const generationSpaced = await collect({
    env: envWith({ OPENCHATCUT_GENERATION_JOB_STORE: ` ${join(dataDir, 'legacy-jobs.json')} ` }),
  });
  assert.equal(statusOf(generationSpaced, 'generation-job-store'), 'warn',
    'space-padded generation store warns (taken verbatim at runtime)');

  const generationRelative = await collect({
    env: envWith({ OPENCHATCUT_GENERATION_JOB_STORE: 'legacy-jobs.json' }),
  });
  assert.equal(statusOf(generationRelative, 'generation-job-store'), 'warn',
    'relative generation store warns (cwd-dependent)');
  assert.ok(messageOf(generationRelative, 'generation-job-store').includes(join(cwd, 'legacy-jobs.json')),
    'relative warn shows the cwd-resolved path');

  const generationIsDir = await collect({
    env: envWith({ OPENCHATCUT_GENERATION_JOB_STORE: dataDir }),
  });
  assert.equal(statusOf(generationIsDir, 'generation-job-store'), 'warn',
    'generation store pointing at a directory warns');

  const generationBlocked = await collect({
    env: envWith({ OPENCHATCUT_GENERATION_JOB_STORE: join(blockerFile, 'legacy-jobs.json') }),
  });
  assert.equal(statusOf(generationBlocked, 'generation-job-store'), 'warn',
    'generation store behind a regular file warns');

  const authInside = await collect({
    env: envWith({ OPENCHATCUT_PROJECT_STORE_AUTH_DIR: join(dataDir, 'auth') }),
  });
  assert.equal(statusOf(authInside, 'project-store-auth-dir'), 'ok',
    'configured auth dir inside the data dir is ok');
  assert.equal(authInside.summary.warn, 0, 'valid auth dir adds no warning');

  const authOutside = await collect({
    env: envWith({ OPENCHATCUT_PROJECT_STORE_AUTH_DIR: join(cwd, 'auth') }),
  });
  assert.equal(statusOf(authOutside, 'project-store-auth-dir'), 'warn',
    'auth dir outside the data volume warns in server mode (ephemeral)');

  const authRelative = await collect({
    env: envWith({ OPENCHATCUT_PROJECT_STORE_AUTH_DIR: 'auth' }),
  });
  assert.equal(statusOf(authRelative, 'project-store-auth-dir'), 'warn',
    'relative auth dir warns (cwd-dependent)');

  const authBlank = await collect({
    env: envWith({ OPENCHATCUT_PROJECT_STORE_AUTH_DIR: '   ' }),
  });
  assert.equal(statusOf(authBlank, 'project-store-auth-dir'), 'info',
    'blank auth dir counts as unset');

  const authIsFile = await collect({
    env: envWith({ OPENCHATCUT_PROJECT_STORE_AUTH_DIR: blockerFile }),
  });
  assert.equal(statusOf(authIsFile, 'project-store-auth-dir'), 'warn',
    'auth dir pointing at a regular file warns');

  const authBlocked = await collect({
    env: envWith({ OPENCHATCUT_PROJECT_STORE_AUTH_DIR: join(blockerFile, 'auth') }),
  });
  assert.equal(statusOf(authBlocked, 'project-store-auth-dir'), 'warn',
    'auth dir behind a regular file warns');

  // Isolated dev profile: overrides are ignored at runtime, so warn.
  const isolatedOverrides = await collect({
    env: envWith({
      OPENCHATCUT_DEV_PROFILE_ID: '11111111-1111-4111-8111-111111111111',
      OPENCHATCUT_GENERATION_JOB_STORE: join(dataDir, 'legacy-jobs.json'),
      OPENCHATCUT_PROJECT_STORE_AUTH_DIR: join(dataDir, 'auth'),
    }),
  });
  assert.equal(statusOf(isolatedOverrides, 'generation-job-store'), 'warn',
    'generation override ignored under isolated dev profile warns');
  assert.equal(statusOf(isolatedOverrides, 'project-store-auth-dir'), 'warn',
    'auth override ignored under isolated dev profile warns');

  const longOutside = `/${'z'.repeat(200)}/legacy-jobs.json`;
  const generationLong = await collect({
    env: envWith({ OPENCHATCUT_GENERATION_JOB_STORE: longOutside }),
  });
  assert.equal(statusOf(generationLong, 'generation-job-store'), 'warn', 'long outside path warns');
  assert.ok(!messageOf(generationLong, 'generation-job-store').includes(longOutside),
    'configured path echoed truncated, never in full');
  assert.ok(messageOf(generationLong, 'generation-job-store').includes('…'),
    'truncation marker shown');

  // --- dist ---------------------------------------------------------------------------
  const missingDist = await collect({ distDir: join(root, 'no-dist-here') });
  assert.equal(statusOf(missingDist, 'dist'), 'warn', 'missing dist/index.html warns, not errors');

  // --- media binaries -------------------------------------------------------------------
  const ffmpegDown = await collect({
    checkBinary: async (name, bin) => (name === 'ffmpeg'
      ? { name, bin, ok: false, error: 'spawn ENOENT', hint: 'install ffmpeg' }
      : okBinary(name, bin)),
  });
  assert.equal(statusOf(ffmpegDown, 'ffmpeg'), 'error', 'broken ffmpeg is an error');
  assert.equal(statusOf(ffmpegDown, 'ffprobe'), 'ok');
  assert.equal(statusOf(ffmpegDown, 'ffmpeg-libass'), 'info', 'libass skipped when ffmpeg is down');

  const ffprobeDown = await collect({
    checkBinary: async (name, bin) => (name === 'ffprobe'
      ? { name, bin, ok: false, error: 'spawn ENOENT' }
      : okBinary(name, bin)),
  });
  assert.equal(statusOf(ffprobeDown, 'ffprobe'), 'error', 'broken ffprobe is an error');

  // Blank binary overrides are ignored by the runtime resolver, so the
  // check warns (naming the var) instead of passing on a bin that the
  // runtime would never spawn — and checkBinary never sees a blank bin.
  const seenBins: Record<string, string> = {};
  const blankOverride = await collect({
    env: { ...goodEnv, OPENCHATCUT_FFMPEG: '  ', OPENCHATCUT_FFPROBE: '' },
    checkBinary: async (name, bin) => { seenBins[name] = bin; return okBinary(name, bin); },
  });
  assert.equal(statusOf(blankOverride, 'ffmpeg'), 'warn', 'blank OPENCHATCUT_FFMPEG warns');
  assert.ok(messageOf(blankOverride, 'ffmpeg').includes('OPENCHATCUT_FFMPEG'));
  assert.equal(statusOf(blankOverride, 'ffprobe'), 'warn', 'blank OPENCHATCUT_FFPROBE warns');
  assert.ok(messageOf(blankOverride, 'ffprobe').includes('OPENCHATCUT_FFPROBE'));
  assert.ok(seenBins.ffmpeg!.trim().length > 0 && seenBins.ffprobe!.trim().length > 0,
    'checked bins are the effective non-blank runtime bins');

  const noLibass = await collect({ checkLibass: async () => false });
  assert.equal(statusOf(noLibass, 'ffmpeg-libass'), 'warn',
    'ffmpeg without libass warns (burned Arabic captions would fail)');
  assert.equal(statusOf(good, 'ffmpeg-libass'), 'ok');

  // --- resource guardrails: effective values mirror the runtime resolvers --------
  // Invalid/clamped values never crash the server, so they warn with the
  // effective value instead of erroring; a percent is valid input.
  for (const bad of ['-2', 'two', '1.5']) {
    const result = await collect({ env: envWith({ OPENCHATCUT_RENDER_CONCURRENCY: bad }) });
    assert.equal(statusOf(result, 'render-concurrency'), 'warn', `concurrency ${bad} warns (auto fallback)`);
    assert.ok(!messageOf(result, 'render-concurrency').includes(bad),
      'raw invalid concurrency never echoed');
    const exportsResult = await collect({ env: envWith({ OPENCHATCUT_MAX_ACTIVE_EXPORTS: bad }) });
    assert.equal(statusOf(exportsResult, 'max-active-exports'), 'warn', `max exports ${bad} warns (default 1)`);
  }
  const zeroConcurrency = await collect({ env: envWith({ OPENCHATCUT_RENDER_CONCURRENCY: '0' }) });
  assert.equal(statusOf(zeroConcurrency, 'render-concurrency'), 'warn', 'concurrency 0 clamps to 1');
  const percentConcurrency = await collect({ env: envWith({ OPENCHATCUT_RENDER_CONCURRENCY: '1%' }) });
  assert.equal(statusOf(percentConcurrency, 'render-concurrency'), 'ok', 'percent concurrency is valid');
  assert.ok(messageOf(percentConcurrency, 'render-concurrency').includes('1%'),
    'percent shown with effective tabs');
  const highPercent = await collect({ env: envWith({ OPENCHATCUT_RENDER_CONCURRENCY: '150%' }) });
  assert.equal(statusOf(highPercent, 'render-concurrency'), 'warn', 'percent > 100 clamps');
  const highConcurrency = await collect({ env: envWith({ OPENCHATCUT_RENDER_CONCURRENCY: '8' }) });
  assert.equal(statusOf(highConcurrency, 'render-concurrency'), 'warn', 'concurrency > 4 warns on a small VPS');
  const highExports = await collect({ env: envWith({ OPENCHATCUT_MAX_ACTIVE_EXPORTS: '3' }) });
  assert.equal(statusOf(highExports, 'max-active-exports'), 'warn', 'max exports > 2 warns on a small VPS');
  const clampedExports = await collect({ env: envWith({ OPENCHATCUT_MAX_ACTIVE_EXPORTS: '99' }) });
  assert.equal(statusOf(clampedExports, 'max-active-exports'), 'warn', 'max exports 99 clamps');
  assert.ok(messageOf(clampedExports, 'max-active-exports').includes('4'),
    'clamped max exports effective 4 shown');
  const zeroExports = await collect({ env: envWith({ OPENCHATCUT_MAX_ACTIVE_EXPORTS: '0' }) });
  assert.equal(statusOf(zeroExports, 'max-active-exports'), 'warn', 'max exports 0 clamps to 1');
  const unsetLimits = await collect({
    env: envWith({ OPENCHATCUT_RENDER_CONCURRENCY: undefined, OPENCHATCUT_MAX_ACTIVE_EXPORTS: undefined }),
  });
  assert.equal(statusOf(unsetLimits, 'render-concurrency'), 'info', 'unset concurrency is info (auto)');
  assert.equal(statusOf(unsetLimits, 'max-active-exports'), 'info', 'unset max exports is info (default 1)');

  // --- per-file upload cap ---------------------------------------------------------
  assert.equal(statusOf(good, 'upload-max-bytes'), 'ok', 'valid upload cap under free disk is ok');
  for (const bad of ['abc', '0', '-5']) {
    const result = await collect({ env: envWith({ UPLOAD_MAX_BYTES: bad }) });
    assert.equal(statusOf(result, 'upload-max-bytes'), 'warn', `upload cap ${bad} warns (20 GiB fallback)`);
    assert.ok(messageOf(result, 'upload-max-bytes').includes('20.0 GB'),
      'fallback upload cap shown');
  }
  const hugeUpload = await collect({ env: envWith({ UPLOAD_MAX_BYTES: String(50 * 1024 ** 3) }) });
  assert.equal(statusOf(hugeUpload, 'upload-max-bytes'), 'warn',
    'upload cap above free disk warns (fake disk is 10 GiB)');
  const unsetUpload = await collect({ env: envWith({ UPLOAD_MAX_BYTES: undefined }) });
  assert.equal(statusOf(unsetUpload, 'upload-max-bytes'), 'warn',
    'unset 20 GiB default above 10 GiB free disk warns');
  const roomyDisk = await collect({
    env: envWith({ UPLOAD_MAX_BYTES: undefined }),
    statfsFn: async () => ({ bavail: 100 * 1024 * 1024, bsize: 1024 }), // 100 GiB
  });
  assert.equal(statusOf(roomyDisk, 'upload-max-bytes'), 'info',
    'unset upload cap is info when the disk can hold it');

  // --- CPU guardrails: derivative concurrency + ffmpeg threads --------------------
  // goodEnv leaves both unset: info with the effective defaults, no warning.
  assert.equal(statusOf(good, 'derivative-concurrency'), 'info', 'unset derivative concurrency is info');
  assert.ok(messageOf(good, 'derivative-concurrency').includes('2'),
    'default derivative concurrency 2 shown');
  assert.equal(statusOf(good, 'ffmpeg-threads'), 'info', 'unset ffmpeg threads is info');
  const ffmpegDefault = resolveFfmpegThreadsEnv(undefined, {});
  assert.ok(messageOf(good, 'ffmpeg-threads').includes(String(ffmpegDefault.effective)),
    'default ffmpeg thread count shown');
  assert.ok(messageOf(good, 'ffmpeg-threads').includes(String(ffmpegDefault.cores)),
    'core count shown');

  const cpuOk = await collect({
    env: envWith({ OPENCHATCUT_DERIVATIVE_CONCURRENCY: '3', OPENCHATCUT_FFMPEG_THREADS: '1' }),
  });
  assert.equal(statusOf(cpuOk, 'derivative-concurrency'), 'ok', 'valid derivative concurrency is ok');
  assert.ok(messageOf(cpuOk, 'derivative-concurrency').includes('=3'), 'effective concurrency shown');
  assert.equal(statusOf(cpuOk, 'ffmpeg-threads'), 'ok', 'valid ffmpeg threads is ok');
  assert.ok(messageOf(cpuOk, 'ffmpeg-threads').includes('=1'), 'effective thread count shown');
  assert.equal(cpuOk.summary.warn, 0, 'valid CPU knobs add no warning');

  const derivativeFraction = await collect({
    env: envWith({ OPENCHATCUT_DERIVATIVE_CONCURRENCY: '2.9' }),
  });
  assert.equal(statusOf(derivativeFraction, 'derivative-concurrency'), 'ok',
    '"2.9" keeps parseInt semantics (runs at 2)');
  assert.ok(messageOf(derivativeFraction, 'derivative-concurrency').includes('=2'));

  const derivativeInvalid = await collect({
    env: envWith({ OPENCHATCUT_DERIVATIVE_CONCURRENCY: 'abc' }),
  });
  assert.equal(statusOf(derivativeInvalid, 'derivative-concurrency'), 'warn',
    'invalid derivative concurrency warns (falls back, never crashes)');
  assert.ok(messageOf(derivativeInvalid, 'derivative-concurrency').includes('2'),
    'fallback concurrency shown');
  assert.ok(!messageOf(derivativeInvalid, 'derivative-concurrency').includes('abc'),
    'raw invalid value never echoed');

  for (const [raw, effective] of [['99', '4'], ['0', '1'], ['-5', '1']] as const) {
    const result = await collect({ env: envWith({ OPENCHATCUT_DERIVATIVE_CONCURRENCY: raw }) });
    assert.equal(statusOf(result, 'derivative-concurrency'), 'warn',
      `derivative concurrency ${raw} warns (clamped)`);
    assert.ok(messageOf(result, 'derivative-concurrency').includes(effective),
      `clamped concurrency ${effective} shown for ${raw}`);
  }

  const ffmpegInvalid = await collect({ env: envWith({ OPENCHATCUT_FFMPEG_THREADS: 'abc' }) });
  assert.equal(statusOf(ffmpegInvalid, 'ffmpeg-threads'), 'warn',
    'invalid ffmpeg threads warns (falls back, never crashes)');
  assert.ok(messageOf(ffmpegInvalid, 'ffmpeg-threads').includes(String(ffmpegDefault.effective)),
    'fallback thread count shown');
  assert.ok(!messageOf(ffmpegInvalid, 'ffmpeg-threads').includes('abc'),
    'raw invalid value never echoed');
  for (const bad of ['0', '-3', '0.5']) {
    const result = await collect({ env: envWith({ OPENCHATCUT_FFMPEG_THREADS: bad }) });
    assert.equal(statusOf(result, 'ffmpeg-threads'), 'warn', `ffmpeg threads ${bad} warns`);
  }

  const ffmpegClamped = await collect({ env: envWith({ OPENCHATCUT_FFMPEG_THREADS: '999999' }) });
  assert.equal(statusOf(ffmpegClamped, 'ffmpeg-threads'), 'warn',
    'ffmpeg threads above the core count warns (clamped)');
  assert.ok(messageOf(ffmpegClamped, 'ffmpeg-threads').includes(String(ffmpegDefault.cores)),
    'clamped thread count (core count) shown');

  // --- graceful shutdown timeout -----------------------------------------------------
  assert.equal(statusOf(good, 'shutdown-timeout'), 'info', 'unset shutdown timeout is info (25s default)');
  assert.equal(statusOf(local, 'shutdown-timeout'), 'info');
  const shutdownOk = await collect({ env: envWith({ OPENCHATCUT_SHUTDOWN_TIMEOUT_MS: '25000' }) });
  assert.equal(statusOf(shutdownOk, 'shutdown-timeout'), 'ok', '25s drain timeout is ok');
  assert.equal(shutdownOk.summary.warn, 0, 'valid shutdown timeout adds no warning');
  const shutdownZero = await collect({ env: envWith({ OPENCHATCUT_SHUTDOWN_TIMEOUT_MS: '0' }) });
  assert.equal(statusOf(shutdownZero, 'shutdown-timeout'), 'ok', '0 (force immediately) is a valid choice');
  for (const bad of ['abc', '-5', 'NaN', 'Infinity']) {
    const result = await collect({ env: envWith({ OPENCHATCUT_SHUTDOWN_TIMEOUT_MS: bad }) });
    assert.equal(statusOf(result, 'shutdown-timeout'), 'warn',
      `invalid shutdown timeout ${bad} warns (falls back to default, never crashes)`);
  }
  const shutdownLong = await collect({ env: envWith({ OPENCHATCUT_SHUTDOWN_TIMEOUT_MS: '60000' }) });
  assert.equal(statusOf(shutdownLong, 'shutdown-timeout'), 'warn',
    'drain timeout above the 30s container grace period warns');
  const shutdownHuge = await collect({ env: envWith({ OPENCHATCUT_SHUTDOWN_TIMEOUT_MS: '999999' }) });
  assert.equal(statusOf(shutdownHuge, 'shutdown-timeout'), 'warn', 'huge drain timeout warns (and clamps)');

  // --- auth throttling -----------------------------------------------------------------
  assert.equal(statusOf(good, 'auth-throttle'), 'info', 'unset throttle knobs are info (defaults)');
  const throttleOk = await collect({
    env: envWith({ OPENCHATCUT_AUTH_MAX_FAILURES: '5', OPENCHATCUT_TRUST_PROXY: '1' }),
  });
  assert.equal(statusOf(throttleOk, 'auth-throttle'), 'ok',
    'valid throttle knobs + trust proxy behind https editor URL are ok');
  for (const bad of ['abc', '0', '-3']) {
    const result = await collect({ env: envWith({ OPENCHATCUT_AUTH_MAX_FAILURES: bad }) });
    assert.equal(statusOf(result, 'auth-throttle'), 'warn',
      `invalid throttle value ${bad} warns (falls back to default, never disables)`);
  }
  const trustNoHttps = await collect({
    env: envWith({
      OPENCHATCUT_TRUST_PROXY: '1',
      OPENCHATCUT_EDITOR_URL: 'http://cut.example.com',
    }),
  });
  assert.equal(statusOf(trustNoHttps, 'auth-throttle'), 'warn',
    'trust proxy without https editor URL warns');
  for (const bad of ['enabled', 'y', '2']) {
    const result = await collect({ env: envWith({ OPENCHATCUT_TRUST_PROXY: bad }) });
    assert.equal(statusOf(result, 'auth-throttle'), 'warn',
      `invalid trust-proxy value ${bad} warns instead of silently disabling`);
    assert.ok(messageOf(result, 'auth-throttle').includes('OPENCHATCUT_TRUST_PROXY'),
      'invalid trust-proxy warning names the variable');
    if (bad !== 'y') {
      assert.ok(!messageOf(result, 'auth-throttle').includes(bad),
        'raw invalid value is not echoed');
    }
  }
  const trustInvalidPlusKnob = await collect({
    env: envWith({ OPENCHATCUT_TRUST_PROXY: 'enabled', OPENCHATCUT_AUTH_MAX_FAILURES: 'abc' }),
  });
  assert.equal(statusOf(trustInvalidPlusKnob, 'auth-throttle'), 'warn');
  assert.ok(messageOf(trustInvalidPlusKnob, 'auth-throttle').includes('OPENCHATCUT_AUTH_MAX_FAILURES')
    && messageOf(trustInvalidPlusKnob, 'auth-throttle').includes('OPENCHATCUT_TRUST_PROXY'),
  'both invalid names reported together');
  const trustDisabled = await collect({
    env: envWith({ OPENCHATCUT_TRUST_PROXY: 'off' }),
  });
  assert.equal(statusOf(trustDisabled, 'auth-throttle'), 'ok',
    'explicit trust-proxy opt-out is a valid choice, not a warning');
  assert.ok(messageOf(trustDisabled, 'auth-throttle').includes('مقفول صراحة'),
    'explicit opt-out is named in the ok message');


  // --- HTTP timeouts + connection limit ----------------------------------------------
  assert.equal(statusOf(good, 'http-timeouts'), 'info', 'unset HTTP timeouts are info (defaults)');
  assert.ok(messageOf(good, 'http-timeouts').includes('10000'), 'default headers timeout shown');
  assert.ok(messageOf(good, 'http-timeouts').includes('100000'), 'default keep-alive timeout shown');
  assert.ok(messageOf(good, 'http-timeouts').includes('من غير سقف'), 'default request timeout is uncapped');
  assert.equal(statusOf(good, 'http-max-connections'), 'info', 'unset connection limit is info');
  assert.ok(messageOf(good, 'http-max-connections').includes('256'), 'default main cap shown');
  assert.ok(messageOf(good, 'http-max-connections').includes('32'), 'default mobile cap shown');

  const httpOk = await collect({
    env: envWith({
      OPENCHATCUT_HTTP_HEADERS_TIMEOUT_MS: '15000',
      OPENCHATCUT_HTTP_KEEP_ALIVE_TIMEOUT_MS: '60000',
      OPENCHATCUT_HTTP_REQUEST_TIMEOUT_MS: '300000',
      OPENCHATCUT_HTTP_MAX_CONNECTIONS: '128',
    }),
  });
  assert.equal(statusOf(httpOk, 'http-timeouts'), 'ok', 'valid HTTP timeouts are ok');
  assert.ok(messageOf(httpOk, 'http-timeouts').includes('15000'), 'effective headers timeout shown');
  assert.ok(messageOf(httpOk, 'http-timeouts').includes('300000'), 'effective request timeout shown');
  assert.equal(statusOf(httpOk, 'http-max-connections'), 'ok', 'valid connection limit is ok');
  assert.ok(messageOf(httpOk, 'http-max-connections').includes('128'), 'effective cap shown for both servers');
  assert.equal(httpOk.summary.warn, 0, 'valid HTTP knobs add no warning');

  const requestZero = await collect({ env: envWith({ OPENCHATCUT_HTTP_REQUEST_TIMEOUT_MS: '0' }) });
  assert.equal(statusOf(requestZero, 'http-timeouts'), 'ok', 'request timeout 0 (uncapped) is valid');

  for (const bad of ['abc', '-5', '0', '500', 'Infinity']) {
    const result = await collect({ env: envWith({ OPENCHATCUT_HTTP_HEADERS_TIMEOUT_MS: bad }) });
    assert.equal(statusOf(result, 'http-timeouts'), 'warn',
      `invalid headers timeout ${bad} warns (falls back, never unguards)`);
    assert.ok(messageOf(result, 'http-timeouts').includes('10000'),
      `fallback headers timeout shown for ${bad}`);
  }
  const badKeepAlive = await collect({ env: envWith({ OPENCHATCUT_HTTP_KEEP_ALIVE_TIMEOUT_MS: 'soon' }) });
  assert.equal(statusOf(badKeepAlive, 'http-timeouts'), 'warn', 'invalid keep-alive timeout warns');
  assert.ok(messageOf(badKeepAlive, 'http-timeouts').includes('100000'), 'fallback keep-alive shown');
  const badRequest = await collect({ env: envWith({ OPENCHATCUT_HTTP_REQUEST_TIMEOUT_MS: '-1' }) });
  assert.equal(statusOf(badRequest, 'http-timeouts'), 'warn', 'negative request timeout warns');

  const clampedTimeout = await collect({ env: envWith({ OPENCHATCUT_HTTP_HEADERS_TIMEOUT_MS: '999999' }) });
  assert.equal(statusOf(clampedTimeout, 'http-timeouts'), 'warn', 'headers timeout above cap warns (clamped)');
  assert.ok(messageOf(clampedTimeout, 'http-timeouts').includes('120000'), 'clamped headers value shown');

  const adjusted = await collect({
    env: envWith({
      OPENCHATCUT_HTTP_HEADERS_TIMEOUT_MS: '30000',
      OPENCHATCUT_HTTP_REQUEST_TIMEOUT_MS: '20000',
    }),
  });
  assert.equal(statusOf(adjusted, 'http-timeouts'), 'warn',
    'request timeout shorter than headers timeout warns (headers adjusted down)');
  assert.ok(messageOf(adjusted, 'http-timeouts').includes('20000'), 'adjusted effective value shown');

  const invalidPlusAdjusted = await collect({
    env: envWith({
      OPENCHATCUT_HTTP_HEADERS_TIMEOUT_MS: 'abc',
      OPENCHATCUT_HTTP_REQUEST_TIMEOUT_MS: '5000',
    }),
  });
  assert.equal(statusOf(invalidPlusAdjusted, 'http-timeouts'), 'warn',
    'invalid headers + short request still warns');
  assert.ok(messageOf(invalidPlusAdjusted, 'http-timeouts').includes('فاسدة'),
    'invalid headers not hidden by the adjustment');

  for (const bad of ['abc', '0', '-3', '4']) {
    const result = await collect({ env: envWith({ OPENCHATCUT_HTTP_MAX_CONNECTIONS: bad }) });
    assert.equal(statusOf(result, 'http-max-connections'), 'warn',
      `invalid connection limit ${bad} warns (falls back, cap cannot be disabled)`);
    assert.ok(messageOf(result, 'http-max-connections').includes('256'),
      `fallback main cap shown for ${bad}`);
  }
  const clampedConnections = await collect({ env: envWith({ OPENCHATCUT_HTTP_MAX_CONNECTIONS: '100000' }) });
  assert.equal(statusOf(clampedConnections, 'http-max-connections'), 'warn',
    'connection limit above ceiling warns (clamped)');
  assert.ok(messageOf(clampedConnections, 'http-max-connections').includes('4096'),
    'clamped connection cap shown');

  // --- hardware encoding knobs -----------------------------------------------------
  // All three are silently ignored when mistyped at runtime; the check
  // must surface that (warn + effective fallback), never error.
  assert.equal(statusOf(good, 'hardware-encoding'), 'info',
    'unset hardware-encoding knobs are info (auto-detect, libx264 fallback)');
  assert.ok(messageOf(good, 'hardware-encoding').includes('libx264'),
    'software fallback named when unset');

  const hwDisabled = await collect({
    env: envWith({ OPENCHATCUT_DISABLE_HARDWARE_ENCODING: '1' }),
  });
  assert.equal(statusOf(hwDisabled, 'hardware-encoding'), 'ok', 'disable=1 is ok');
  assert.ok(messageOf(hwDisabled, 'hardware-encoding').includes('libx264'),
    'disabled means software libx264');
  assert.equal(hwDisabled.summary.warn, 0, 'valid disable adds no warning');

  for (const bad of ['on', 'enabled', '0', 'false', ' 1']) {
    const result = await collect({
      env: envWith({ OPENCHATCUT_DISABLE_HARDWARE_ENCODING: bad }),
    });
    assert.equal(statusOf(result, 'hardware-encoding'), 'warn',
      `disable=${JSON.stringify(bad)} warns (silently ignored at runtime)`);
    assert.ok(messageOf(result, 'hardware-encoding').includes('OPENCHATCUT_DISABLE_HARDWARE_ENCODING'),
      'ignored disable var named');
  }

  const hwForced = await collect({ env: envWith({ OPENCHATCUT_H264_ENCODER: 'h264_nvenc' }) });
  assert.equal(statusOf(hwForced, 'hardware-encoding'), 'ok', 'forced known encoder is ok');
  assert.ok(messageOf(hwForced, 'hardware-encoding').includes('h264_nvenc'),
    'forced encoder shown');
  assert.equal(hwForced.summary.warn, 0, 'valid forced encoder adds no warning');

  const hwForcedSoftware = await collect({ env: envWith({ OPENCHATCUT_H264_ENCODER: ' libx264 ' }) });
  assert.equal(statusOf(hwForcedSoftware, 'hardware-encoding'), 'ok',
    'forced libx264 (trimmed) is ok');

  const hwUnknown = await collect({ env: envWith({ OPENCHATCUT_H264_ENCODER: 'bogus' }) });
  assert.equal(statusOf(hwUnknown, 'hardware-encoding'), 'warn',
    'forced unknown encoder warns (auto-detect fallback)');
  assert.ok(messageOf(hwUnknown, 'hardware-encoding').includes('bogus'),
    'mistyped encoder name echoed');
  const hwUpper = await collect({ env: envWith({ OPENCHATCUT_H264_ENCODER: 'H264_NVENC' }) });
  assert.equal(statusOf(hwUpper, 'hardware-encoding'), 'warn',
    'encoder names are case-sensitive at runtime');

  const hwVaapi = await collect({ env: envWith({ OPENCHATCUT_VAAPI_DEVICE: '/dev/dri/renderD129' }) });
  assert.equal(statusOf(hwVaapi, 'hardware-encoding'), 'ok', 'valid VAAPI device is ok');
  assert.ok(messageOf(hwVaapi, 'hardware-encoding').includes('/dev/dri/renderD129'),
    'effective VAAPI device shown');
  assert.equal(hwVaapi.summary.warn, 0, 'valid VAAPI device adds no warning');

  const hwVaapiBad = await collect({ env: envWith({ OPENCHATCUT_VAAPI_DEVICE: '/dev/dri/card0' }) });
  assert.equal(statusOf(hwVaapiBad, 'hardware-encoding'), 'warn',
    'invalid VAAPI device warns (default render node fallback)');
  assert.ok(messageOf(hwVaapiBad, 'hardware-encoding').includes('/dev/dri/renderD128'),
    'fallback VAAPI device shown');

  const hwConflict = await collect({
    env: envWith({
      OPENCHATCUT_DISABLE_HARDWARE_ENCODING: 'yes',
      OPENCHATCUT_H264_ENCODER: 'h264_qsv',
    }),
  });
  assert.equal(statusOf(hwConflict, 'hardware-encoding'), 'warn',
    'disabled + forced hardware encoder warns (forced encoder ignored)');
  assert.ok(messageOf(hwConflict, 'hardware-encoding').includes('h264_qsv'),
    'ignored forced encoder named');

  const hwNoConflict = await collect({
    env: envWith({
      OPENCHATCUT_DISABLE_HARDWARE_ENCODING: 'true',
      OPENCHATCUT_H264_ENCODER: 'libx264',
    }),
  });
  assert.equal(statusOf(hwNoConflict, 'hardware-encoding'), 'ok',
    'disabled + forced libx264 agree (both software), no warning');


  // --- render env overrides (CC_RENDER_*) -------------------------------------
  // All four switches fall back silently when mistyped; unset is info,
  // a valid override is ok, anything blank/unknown/clamped/tiny is one
  // aggregated warn naming the variable.
  assert.equal(statusOf(good, 'render-env-overrides'), 'info',
    'unset render overrides are info (platform defaults)');
  for (const envName of ['CC_RENDER_GL', 'CC_RENDER_VIDEO_DECODER',
    'CC_RENDER_TIMEOUT_MS', 'CC_RENDER_OFFTHREAD_CACHE_BYTES']) {
    assert.ok(messageOf(good, 'render-env-overrides').includes(envName),
      `info message names ${envName}`);
  }
  const renderValid = await collect({
    env: envWith({ CC_RENDER_GL: 'swangle', CC_RENDER_TIMEOUT_MS: '120000' }),
  });
  assert.equal(statusOf(renderValid, 'render-env-overrides'), 'ok',
    'valid GL + timeout overrides are ok');
  assert.ok(messageOf(renderValid, 'render-env-overrides').includes('swangle'));
  for (const [patch, envName] of [
    [{ CC_RENDER_GL: 'swangel' }, 'CC_RENDER_GL'],
    [{ CC_RENDER_GL: ' swangle' }, 'CC_RENDER_GL'],
    [{ CC_RENDER_GL: '  ' }, 'CC_RENDER_GL'],
    [{ CC_RENDER_VIDEO_DECODER: 'offthred' }, 'CC_RENDER_VIDEO_DECODER'],
    [{ CC_RENDER_TIMEOUT_MS: '10m' }, 'CC_RENDER_TIMEOUT_MS'],
    [{ CC_RENDER_TIMEOUT_MS: '5000' }, 'CC_RENDER_TIMEOUT_MS'],
    [{ CC_RENDER_OFFTHREAD_CACHE_BYTES: '256MB' }, 'CC_RENDER_OFFTHREAD_CACHE_BYTES'],
    [{ CC_RENDER_OFFTHREAD_CACHE_BYTES: '1024' }, 'CC_RENDER_OFFTHREAD_CACHE_BYTES'],
  ] as const) {
    const result = await collect({ env: envWith(patch) });
    assert.equal(statusOf(result, 'render-env-overrides'), 'warn',
      `${envName}=${Object.values(patch)[0]} warns instead of silently defaulting`);
    assert.ok(messageOf(result, 'render-env-overrides').includes(envName),
      `warn message names ${envName}`);
  }


  // --- render paths (browser / bundle / compositor binaries) ----------------------
  // A configured path is checked against the real filesystem: unset is
  // info (Remotion supplies its own), all-valid is ok, and anything
  // blank/relative/missing/incomplete is one aggregated warn naming the
  // variable — instead of failing at export time.
  assert.equal(statusOf(good, 'render-paths'), 'info',
    'unset render paths are info (Remotion defaults)');
  for (const envName of ['CC_BROWSER_EXECUTABLE', 'CC_REMOTION_BUNDLE',
    'CC_REMOTION_BINARIES_DIR', 'CC_REMOTION_HARDWARE_BINARIES_DIR']) {
    assert.ok(messageOf(good, 'render-paths').includes(envName),
      `info message names ${envName}`);
  }
  const fakeBrowser = join(root, 'headless-shell');
  await writeFile(fakeBrowser, '#!/bin/sh\n');
  await chmod(fakeBrowser, 0o755);
  const fakeBundle = join(root, 'render-bundle');
  await mkdir(fakeBundle, { recursive: true });
  const fakeBinaries = join(root, 'compositor-binaries');
  await mkdir(fakeBinaries, { recursive: true });
  for (const name of ['remotion', 'ffmpeg', 'ffprobe']) {
    await writeFile(join(fakeBinaries, name), 'binary');
  }
  const fakeHardwareBinaries = join(root, 'compositor-binaries-hw');
  await mkdir(fakeHardwareBinaries, { recursive: true });
  for (const name of ['remotion', 'ffmpeg', 'ffprobe']) {
    await writeFile(join(fakeHardwareBinaries, name), 'binary');
  }
  const renderPathsValid = await collect({
    env: envWith({
      CC_BROWSER_EXECUTABLE: fakeBrowser,
      CC_REMOTION_BUNDLE: fakeBundle,
      CC_REMOTION_BINARIES_DIR: fakeBinaries,
      CC_REMOTION_HARDWARE_BINARIES_DIR: fakeHardwareBinaries,
    }),
  });
  assert.equal(statusOf(renderPathsValid, 'render-paths'), 'ok',
    'all four render paths valid is ok');
  assert.ok(messageOf(renderPathsValid, 'render-paths').includes(fakeBrowser));
  const renderPathsSpaced = await collect({
    env: envWith({ CC_BROWSER_EXECUTABLE: `  ${fakeBrowser}  ` }),
  });
  assert.equal(statusOf(renderPathsSpaced, 'render-paths'), 'ok',
    'surrounding spaces are trimmed like the runtime, not a broken path');
  const stockOnly = await collect({
    env: envWith({ CC_REMOTION_BINARIES_DIR: fakeBinaries }),
  });
  assert.equal(statusOf(stockOnly, 'render-paths'), 'ok',
    'stock binaries alone is ok');
  assert.ok(messageOf(stockOnly, 'render-paths').includes('المحاولة العتادية'),
    'ok message notes the hardware attempt falls back to the stock directory');
  const incompleteBinaries = join(root, 'compositor-binaries-incomplete');
  await mkdir(incompleteBinaries, { recursive: true });
  await writeFile(join(incompleteBinaries, 'remotion'), 'binary');
  await writeFile(join(incompleteBinaries, 'ffmpeg'), 'binary');
  const notExecutable = join(root, 'not-executable-shell');
  await writeFile(notExecutable, 'not a browser');
  await chmod(notExecutable, 0o644);
  await mkdir(join(cwd, 'relative-bundle'), { recursive: true });
  for (const [patch, envName] of [
    [{ CC_BROWSER_EXECUTABLE: join(root, 'no-such-browser') }, 'CC_BROWSER_EXECUTABLE'],
    [{ CC_BROWSER_EXECUTABLE: fakeBundle }, 'CC_BROWSER_EXECUTABLE'],
    [{ CC_BROWSER_EXECUTABLE: '   ' }, 'CC_BROWSER_EXECUTABLE'],
    [{ CC_REMOTION_BUNDLE: join(root, 'no-such-bundle') }, 'CC_REMOTION_BUNDLE'],
    [{ CC_REMOTION_BUNDLE: fakeBrowser }, 'CC_REMOTION_BUNDLE'],
    [{ CC_REMOTION_BUNDLE: 'relative-bundle' }, 'CC_REMOTION_BUNDLE'],
    [{ CC_REMOTION_BINARIES_DIR: join(root, 'no-such-binaries') }, 'CC_REMOTION_BINARIES_DIR'],
    [{ CC_REMOTION_BINARIES_DIR: incompleteBinaries }, 'CC_REMOTION_BINARIES_DIR'],
    [{ CC_REMOTION_HARDWARE_BINARIES_DIR: incompleteBinaries }, 'CC_REMOTION_HARDWARE_BINARIES_DIR'],
  ] as const) {
    const result = await collect({ env: envWith(patch) });
    assert.equal(statusOf(result, 'render-paths'), 'warn',
      `${envName}=${Object.values(patch)[0]} warns instead of failing at export`);
    assert.ok(messageOf(result, 'render-paths').includes(envName),
      `warn message names ${envName}`);
  }
  if (process.platform !== 'win32') {
    const notExecutableResult = await collect({
      env: envWith({ CC_BROWSER_EXECUTABLE: notExecutable }),
    });
    assert.equal(statusOf(notExecutableResult, 'render-paths'), 'warn',
      'a non-executable browser file warns (existence alone is enough only on Windows)');
    assert.ok(messageOf(notExecutableResult, 'render-paths').includes('CC_BROWSER_EXECUTABLE'));
  }
  const incompleteResult = await collect({
    env: envWith({ CC_REMOTION_BINARIES_DIR: incompleteBinaries }),
  });
  assert.ok(messageOf(incompleteResult, 'render-paths').includes('ffprobe'),
    'incomplete binaries warn names the missing binary');
  const relativeResult = await collect({
    env: envWith({ CC_REMOTION_BUNDLE: 'relative-bundle' }),
  });
  assert.ok(messageOf(relativeResult, 'render-paths').includes('نسبي'),
    'relative bundle warns about cwd dependence even when it exists');
  const winBinaries = join(root, 'compositor-binaries-win');
  await mkdir(winBinaries, { recursive: true });
  for (const name of ['remotion.exe', 'ffmpeg.exe', 'ffprobe.exe']) {
    await writeFile(join(winBinaries, name), 'binary');
  }
  const winValid = await collect({
    env: envWith({ CC_REMOTION_BINARIES_DIR: winBinaries }),
    platform: 'win32',
  });
  assert.equal(statusOf(winValid, 'render-paths'), 'ok',
    'windows binaries are checked with .exe names');
  const winMissingExe = await collect({
    env: envWith({ CC_REMOTION_BINARIES_DIR: fakeBinaries }),
    platform: 'win32',
  });
  assert.equal(statusOf(winMissingExe, 'render-paths'), 'warn',
    'extensionless binaries do not satisfy the windows check');
  assert.ok(messageOf(winMissingExe, 'render-paths').includes('remotion.exe'));


  // --- CapCut/JianYing exporter CLI (CAPCUT_CLI) ----------------------------------
  // Unset is info (the pinned package runs through npx), a blank value
  // warns instead of silently winning over the pin, a configured path is
  // checked against the real filesystem, and an unpinned package spec
  // warns because npx would fetch whatever npm serves at export time.
  assert.equal(statusOf(good, 'capcut-cli'), 'info',
    'unset CAPCUT_CLI is info (pinned package via npx)');
  assert.ok(messageOf(good, 'capcut-cli').includes('CAPCUT_CLI'),
    'unset message names CAPCUT_CLI');
  assert.ok(messageOf(good, 'capcut-cli').includes('capcut-cli@'),
    'unset message names the pinned package');
  const capcutSpacedGood = await collect({
    env: envWith({ CAPCUT_CLI: `  ${fakeBrowser}  ` }),
  });
  assert.equal(statusOf(capcutSpacedGood, 'capcut-cli'), 'ok',
    'surrounding spaces are trimmed like the runtime, not a broken path');
  assert.ok(messageOf(capcutSpacedGood, 'capcut-cli').includes(fakeBrowser));
  const capcutPinnedSpec = await collect({
    env: envWith({ CAPCUT_CLI: 'capcut-cli@0.27.0' }),
  });
  assert.equal(statusOf(capcutPinnedSpec, 'capcut-cli'), 'ok',
    'a pinned package spec is ok');
  await writeFile(join(cwd, 'relative-capcut-cli'), '#!/bin/sh\n');
  await chmod(join(cwd, 'relative-capcut-cli'), 0o755);
  for (const patch of [
    { CAPCUT_CLI: '   ' },
    { CAPCUT_CLI: join(root, 'no-such-capcut-cli') },
    { CAPCUT_CLI: `  ${join(root, 'no-such-capcut-cli')}  ` },
    { CAPCUT_CLI: fakeBundle },
    { CAPCUT_CLI: './relative-capcut-cli' },
    { CAPCUT_CLI: 'capcut-cli' },
    { CAPCUT_CLI: 'capcut-cli@latest' },
  ]) {
    const result = await collect({ env: envWith(patch) });
    assert.equal(statusOf(result, 'capcut-cli'), 'warn',
      `CAPCUT_CLI=${patch.CAPCUT_CLI} warns instead of failing at export`);
    assert.ok(messageOf(result, 'capcut-cli').includes('CAPCUT_CLI'),
      'warn message names CAPCUT_CLI');
  }
  if (process.platform !== 'win32') {
    const capcutNotExecutable = await collect({
      env: envWith({ CAPCUT_CLI: notExecutable }),
    });
    assert.equal(statusOf(capcutNotExecutable, 'capcut-cli'), 'warn',
      'a non-executable CAPCUT_CLI file warns (existence alone is enough only on Windows)');
    assert.ok(messageOf(capcutNotExecutable, 'capcut-cli').includes('CAPCUT_CLI'));
  }
  const capcutRelative = await collect({
    env: envWith({ CAPCUT_CLI: './relative-capcut-cli' }),
  });
  assert.ok(messageOf(capcutRelative, 'capcut-cli').includes('نسبي'),
    'relative CAPCUT_CLI warns about cwd dependence even when it exists');

  // --- local transcription CLI (OPENCHATCUT_WHISPER_CLI) ---------------------------
  // Unset with the bundled binary present is ok naming its path; unset
  // with it missing warns (local ASR would spawn a nonexistent
  // candidate); a blank value warns instead of being silently ignored;
  // a configured path is checked against the real filesystem.
  assert.equal(statusOf(good, 'whisper-cli'), 'ok',
    'unset OPENCHATCUT_WHISPER_CLI with bundled binary present is ok');
  assert.ok(messageOf(good, 'whisper-cli').includes(fakeWhisperCli),
    'unset ok message names the bundled path');
  assert.ok(
    good.checks.findIndex((entry) => entry.id === 'whisper-cli')
      === good.checks.findIndex((entry) => entry.id === 'capcut-cli') + 1,
    'whisper-cli runs right after capcut-cli');
  const whisperMissingBundled = await collect({
    whisperCliCandidates: [join(root, 'no-such-bundled-whisper-cli')],
  });
  assert.equal(statusOf(whisperMissingBundled, 'whisper-cli'), 'warn',
    'unset with the bundled binary missing warns instead of failing at transcription');
  assert.ok(messageOf(whisperMissingBundled, 'whisper-cli').includes('OPENCHATCUT_WHISPER_CLI'),
    'missing-bundled warn names OPENCHATCUT_WHISPER_CLI');
  assert.ok(messageOf(whisperMissingBundled, 'whisper-cli').includes('sync:whisper-cli'),
    'missing-bundled warn names the sync fix');
  const whisperSpacedGood = await collect({
    env: envWith({ OPENCHATCUT_WHISPER_CLI: `  ${fakeBrowser}  ` }),
  });
  assert.equal(statusOf(whisperSpacedGood, 'whisper-cli'), 'ok',
    'surrounding spaces are trimmed like the runtime, not a broken path');
  assert.ok(messageOf(whisperSpacedGood, 'whisper-cli').includes(fakeBrowser));
  await writeFile(join(cwd, 'relative-whisper-cli'), '#!/bin/sh\n');
  await chmod(join(cwd, 'relative-whisper-cli'), 0o755);
  for (const patch of [
    { OPENCHATCUT_WHISPER_CLI: '   ' },
    { OPENCHATCUT_WHISPER_CLI: join(root, 'no-such-whisper-cli') },
    { OPENCHATCUT_WHISPER_CLI: `  ${join(root, 'no-such-whisper-cli')}  ` },
    { OPENCHATCUT_WHISPER_CLI: fakeBundle },
    { OPENCHATCUT_WHISPER_CLI: './relative-whisper-cli' },
  ]) {
    const result = await collect({ env: envWith(patch) });
    assert.equal(statusOf(result, 'whisper-cli'), 'warn',
      `OPENCHATCUT_WHISPER_CLI=${patch.OPENCHATCUT_WHISPER_CLI} warns instead of failing at transcription`);
    assert.ok(messageOf(result, 'whisper-cli').includes('OPENCHATCUT_WHISPER_CLI'),
      'warn message names OPENCHATCUT_WHISPER_CLI');
  }
  const whisperBlankMissing = await collect({
    env: envWith({ OPENCHATCUT_WHISPER_CLI: '  ' }),
    whisperCliCandidates: [join(root, 'no-such-bundled-whisper-cli')],
  });
  assert.equal(statusOf(whisperBlankMissing, 'whisper-cli'), 'warn',
    'blank with the bundled binary missing warns about both');
  assert.ok(messageOf(whisperBlankMissing, 'whisper-cli').includes('sync:whisper-cli'));
  if (process.platform !== 'win32') {
    const whisperNotExecutable = await collect({
      env: envWith({ OPENCHATCUT_WHISPER_CLI: notExecutable }),
    });
    assert.equal(statusOf(whisperNotExecutable, 'whisper-cli'), 'warn',
      'a non-executable OPENCHATCUT_WHISPER_CLI file warns (existence alone is enough only on Windows)');
    assert.ok(messageOf(whisperNotExecutable, 'whisper-cli').includes('OPENCHATCUT_WHISPER_CLI'));
  }
  const whisperRelative = await collect({
    env: envWith({ OPENCHATCUT_WHISPER_CLI: './relative-whisper-cli' }),
  });
  assert.ok(messageOf(whisperRelative, 'whisper-cli').includes('نسبي'),
    'relative OPENCHATCUT_WHISPER_CLI warns about cwd dependence even when it exists');

  // --- configured agent-CLI paths -------------------------------------------------
  // A mistyped OPENCHATCUT_*_PATH is silently ignored at runtime (the
  // installation resolvers fall through to auto-detection), so the check
  // must surface it: unset is info, a real executable is ok, anything
  // else configured is one aggregated warn.
  assert.equal(statusOf(good, 'agent-cli-paths'), 'info',
    'unset agent-CLI paths are info (auto-detection)');
  for (const envName of ['OPENCHATCUT_CODEX_PATH', 'OPENCHATCUT_CLAUDE_CODE_PATH',
    'OPENCHATCUT_ANTIGRAVITY_PATH', 'OPENCHATCUT_COPILOT_PATH']) {
    assert.ok(messageOf(good, 'agent-cli-paths').includes(envName),
      `unset message names ${envName}`);
  }
  assert.ok(
    good.checks.findIndex((entry) => entry.id === 'agent-cli-paths')
      < good.checks.findIndex((entry) => entry.id === 'mcp-token'),
    'agent-cli-paths runs before mcp-token');
  assert.equal(statusOf(local, 'agent-cli-paths'), 'info', 'local defaults: agent paths info');

  const fakeAgentCli = join(root, 'fake-agent-cli');
  await writeFile(fakeAgentCli, '#!/bin/sh\nexit 0\n');
  await chmod(fakeAgentCli, 0o755);

  const agentOk = await collect({ env: envWith({ OPENCHATCUT_CODEX_PATH: fakeAgentCli }) });
  assert.equal(statusOf(agentOk, 'agent-cli-paths'), 'ok',
    'configured real executable is ok');
  assert.ok(messageOf(agentOk, 'agent-cli-paths').includes('OPENCHATCUT_CODEX_PATH'),
    'ok message names the configured var');
  assert.ok(messageOf(agentOk, 'agent-cli-paths').includes(fakeAgentCli),
    'ok message shows the resolved path');
  assert.equal(agentOk.summary.warn, 0, 'valid agent path adds no warning');

  const agentBareOk = await collect({
    env: envWith({ OPENCHATCUT_COPILOT_PATH: 'fake-agent-cli', PATH: root }),
  });
  assert.equal(statusOf(agentBareOk, 'agent-cli-paths'), 'ok',
    'bare configured name found on the env PATH is ok');
  assert.ok(messageOf(agentBareOk, 'agent-cli-paths').includes(fakeAgentCli),
    'bare name resolved path shown');

  const typoAgentPath = join(root, 'typo-agent-cli');
  const agentBad = await collect({
    env: envWith({ OPENCHATCUT_CLAUDE_CODE_PATH: typoAgentPath }),
  });
  assert.equal(statusOf(agentBad, 'agent-cli-paths'), 'warn',
    'configured nonexistent path warns (silently ignored at runtime)');
  assert.ok(messageOf(agentBad, 'agent-cli-paths').includes('OPENCHATCUT_CLAUDE_CODE_PATH'),
    'warn names the mistyped var');
  assert.ok(messageOf(agentBad, 'agent-cli-paths').includes(typoAgentPath),
    'warn echoes the mistyped path (not a secret)');
  assert.ok(messageOf(agentBad, 'agent-cli-paths').includes('هيتتجاهل بصمت'),
    'warn says the value is silently ignored');

  const agentMixed = await collect({
    env: envWith({
      OPENCHATCUT_CODEX_PATH: fakeAgentCli,
      OPENCHATCUT_ANTIGRAVITY_PATH: typoAgentPath,
    }),
  });
  assert.equal(statusOf(agentMixed, 'agent-cli-paths'), 'warn',
    'mixed valid + invalid still warns');
  assert.ok(messageOf(agentMixed, 'agent-cli-paths').includes('OPENCHATCUT_ANTIGRAVITY_PATH'),
    'mixed warn names the invalid var');
  assert.ok(messageOf(agentMixed, 'agent-cli-paths').includes('OPENCHATCUT_CODEX_PATH'),
    'mixed warn still shows the valid var');

  const agentBlank = await collect({
    env: envWith({ OPENCHATCUT_CODEX_PATH: '   ' }),
  });
  assert.equal(statusOf(agentBlank, 'agent-cli-paths'), 'info',
    'blank agent path counts as unset');

  const longTypo = `/${'x'.repeat(200)}`;
  const agentLong = await collect({
    env: envWith({ OPENCHATCUT_CODEX_PATH: longTypo }),
  });
  assert.equal(statusOf(agentLong, 'agent-cli-paths'), 'warn', 'long typo path warns');
  assert.ok(!messageOf(agentLong, 'agent-cli-paths').includes(longTypo),
    'mistyped path echoed truncated, never in full');
  assert.ok(messageOf(agentLong, 'agent-cli-paths').includes('…'),
    'truncation marker shown');

  // --- frame-grid label font ------------------------------------------------------
  // A mistyped OPENCHATCUT_FONT_FILE is silently ignored at runtime, and
  // with no system font either the labels depend on fontconfig/PIL
  // defaults. System candidates are injected so no case depends on the
  // host's installed fonts.
  assert.equal(statusOf(good, 'font-file'), 'ok',
    'configured existing font file is ok');
  assert.ok(messageOf(good, 'font-file').includes(fakeFont),
    'ok message shows the configured font path');
  assert.ok(
    good.checks.findIndex((entry) => entry.id === 'agent-cli-paths')
      < good.checks.findIndex((entry) => entry.id === 'font-file'),
    'font-file runs after agent-cli-paths');
  assert.ok(
    good.checks.findIndex((entry) => entry.id === 'font-file')
      < good.checks.findIndex((entry) => entry.id === 'mcp-token'),
    'font-file runs before mcp-token');

  const fontUnsetSystem = await collect({
    env: envWith({ OPENCHATCUT_FONT_FILE: undefined }),
    fontSystemCandidates: [join(root, 'missing-system.ttf'), fakeFont],
  });
  assert.equal(statusOf(fontUnsetSystem, 'font-file'), 'info',
    'unset with a system font is info (auto-detection)');
  assert.ok(messageOf(fontUnsetSystem, 'font-file').includes(fakeFont),
    'info message shows the effective system font');
  assert.equal(fontUnsetSystem.summary.warn, 0, 'system font adds no warning');

  const fontUnsetNone = await collect({
    env: envWith({ OPENCHATCUT_FONT_FILE: undefined }),
    fontSystemCandidates: [join(root, 'missing-system.ttf')],
  });
  assert.equal(statusOf(fontUnsetNone, 'font-file'), 'warn',
    'unset with no font at all warns');
  assert.ok(messageOf(fontUnsetNone, 'font-file').includes('OPENCHATCUT_FONT_FILE'),
    'no-font warn names the fix variable');
  assert.ok(messageOf(fontUnsetNone, 'font-file').includes('fontconfig'),
    'no-font warn says labels depend on fontconfig/PIL');

  const typoFont = join(root, 'typo-font.ttf');
  const fontBad = await collect({
    env: envWith({ OPENCHATCUT_FONT_FILE: typoFont }),
    fontSystemCandidates: [fakeFont],
  });
  assert.equal(statusOf(fontBad, 'font-file'), 'warn',
    'configured nonexistent font warns (silently ignored at runtime)');
  assert.ok(messageOf(fontBad, 'font-file').includes(typoFont),
    'warn echoes the mistyped font path (not a secret)');
  assert.ok(messageOf(fontBad, 'font-file').includes('هيتتجاهل بصمت'),
    'warn says the value is silently ignored');
  assert.ok(messageOf(fontBad, 'font-file').includes(fakeFont),
    'warn shows the effective system font instead');

  const fontBadNone = await collect({
    env: envWith({ OPENCHATCUT_FONT_FILE: typoFont }),
    fontSystemCandidates: [],
  });
  assert.equal(statusOf(fontBadNone, 'font-file'), 'warn',
    'mistyped font with no system fallback still warns');
  assert.ok(messageOf(fontBadNone, 'font-file').includes('مفيش خط خالص'),
    'warn says there is no font at all');

  const fontBlank = await collect({
    env: envWith({ OPENCHATCUT_FONT_FILE: '   ' }),
    fontSystemCandidates: [fakeFont],
  });
  assert.equal(statusOf(fontBlank, 'font-file'), 'info',
    'blank font path counts as unset');

  const longTypoFont = `/${'y'.repeat(200)}.ttf`;
  const fontLong = await collect({
    env: envWith({ OPENCHATCUT_FONT_FILE: longTypoFont }),
    fontSystemCandidates: [fakeFont],
  });
  assert.equal(statusOf(fontLong, 'font-file'), 'warn', 'long typo font path warns');
  assert.ok(!messageOf(fontLong, 'font-file').includes(longTypoFont),
    'mistyped font path echoed truncated, never in full');
  assert.ok(messageOf(fontLong, 'font-file').includes('…'),
    'truncation marker shown');


  // --- home directory ---------------------------------------------------------
  assert.equal(statusOf(good, 'home-dir'), 'ok', 'HOME inside the data dir is ok');
  assert.ok(messageOf(good, 'home-dir').includes(join(dataDir, 'home')),
    'effective home shown');
  assert.equal(statusOf(local, 'home-dir'), 'info', 'local home is info');
  for (const blank of ['', '   ']) {
    const result = await collect({ env: envWith({ HOME: blank }) });
    assert.equal(statusOf(result, 'home-dir'), 'warn',
      `blank HOME ${JSON.stringify(blank)} warns (homedir() returns '' on POSIX)`);
    assert.ok(messageOf(result, 'home-dir').includes('HOME'),
      'blank-HOME warn names the variable');
  }
  const homeRelative = await collect({ env: envWith({ HOME: 'relative-home' }) });
  assert.equal(statusOf(homeRelative, 'home-dir'), 'warn', 'relative HOME warns');
  assert.ok(messageOf(homeRelative, 'home-dir').includes(join(cwd, 'relative-home')),
    'relative HOME warn shows where it resolves');
  const homeOutside = await collect({ env: envWith({ HOME: homeDir }) });
  assert.equal(statusOf(homeOutside, 'home-dir'), 'warn',
    'HOME outside the data dir warns in server mode');
  assert.ok(messageOf(homeOutside, 'home-dir').includes(homeDir),
    'outside-HOME warn echoes the path');
  const homeOutsideLocal = await collect({
    env: { HOME: homeDir },
  });
  assert.equal(statusOf(homeOutsideLocal, 'home-dir'), 'info',
    'HOME outside the data dir is fine locally');
  const homeFile = join(root, 'home-is-a-file');
  await writeFile(homeFile, 'not a directory');
  const homeBlocked = await collect({ env: envWith({ HOME: homeFile }) });
  assert.equal(statusOf(homeBlocked, 'home-dir'), 'warn', 'HOME pointing at a file warns');
  const homeWin32 = await collect({
    env: envWith({ HOME: '' }),
    platform: 'win32',
  });
  assert.equal(statusOf(homeWin32, 'home-dir'), 'warn',
    'win32 ignores HOME and judges the injected home instead');
  assert.ok(!messageOf(homeWin32, 'home-dir').includes('HOME متظبط فاضي'),
    'win32 warn is not about the ignored HOME variable');

  // --- custom skills directory override ---------------------------------------
  assert.equal(statusOf(good, 'skills-dir'), 'info', 'unset skills dir is info');
  assert.ok(messageOf(good, 'skills-dir').includes(
    join(dataDir, 'home', '.openchatcut', 'skills')),
    'unset skills dir shows the default under HOME');
  const skillsBlank = await collect({ env: envWith({ OPENCHATCUT_SKILLS_DIR: '   ' }) });
  assert.equal(statusOf(skillsBlank, 'skills-dir'), 'info',
    'blank skills dir counts as unset (keystore trims)');
  const skillsInside = await collect({
    env: envWith({ OPENCHATCUT_SKILLS_DIR: join(dataDir, 'skills') }),
  });
  assert.equal(statusOf(skillsInside, 'skills-dir'), 'ok',
    'skills dir inside the data dir is ok');
  const skillsRelative = await collect({
    env: envWith({ OPENCHATCUT_SKILLS_DIR: 'relative-skills' }),
  });
  assert.equal(statusOf(skillsRelative, 'skills-dir'), 'warn', 'relative skills dir warns');
  assert.ok(messageOf(skillsRelative, 'skills-dir').includes(join(cwd, 'relative-skills')),
    'relative skills dir warn shows where it resolves');
  const skillsOutside = await collect({
    env: envWith({ OPENCHATCUT_SKILLS_DIR: join(homeDir, 'skills') }),
  });
  assert.equal(statusOf(skillsOutside, 'skills-dir'), 'warn',
    'skills dir outside the data dir warns in server mode');
  const skillsOutsideLocal = await collect({
    env: { OPENCHATCUT_SKILLS_DIR: join(homeDir, 'skills') },
  });
  assert.equal(statusOf(skillsOutsideLocal, 'skills-dir'), 'ok',
    'explicit skills dir outside the data dir is fine locally');
  const skillsFile = join(root, 'skills-is-a-file');
  await writeFile(skillsFile, 'not a directory');
  const skillsBlocked = await collect({
    env: envWith({ OPENCHATCUT_SKILLS_DIR: skillsFile }),
  });
  assert.equal(statusOf(skillsBlocked, 'skills-dir'), 'warn',
    'skills dir pointing at a file warns');

  // --- outbound proxy ---------------------------------------------------------
  assert.equal(statusOf(good, 'outbound-proxy'), 'info', 'no proxy env is info');
  const proxyOk = await collect({
    env: envWith({ HTTPS_PROXY: 'http://proxy.example.com:8080' }),
  });
  assert.equal(statusOf(proxyOk, 'outbound-proxy'), 'ok', 'usable proxy is ok');
  assert.ok(messageOf(proxyOk, 'outbound-proxy').includes('http://proxy.example.com:8080'));
  const proxyBlankShadow = await collect({
    env: envWith({ HTTPS_PROXY: '', HTTP_PROXY: 'http://127.0.0.1:7890' }),
  });
  assert.equal(statusOf(proxyBlankShadow, 'outbound-proxy'), 'warn',
    'blank HTTPS_PROXY warns even when HTTP_PROXY wins');
  assert.ok(messageOf(proxyBlankShadow, 'outbound-proxy').includes('HTTPS_PROXY'));
  assert.ok(messageOf(proxyBlankShadow, 'outbound-proxy').includes('http://127.0.0.1:7890'),
    'warn still shows the effective proxy');
  const proxySocks = await collect({
    env: envWith({ HTTPS_PROXY: 'socks5://127.0.0.1:1080' }),
  });
  assert.equal(statusOf(proxySocks, 'outbound-proxy'), 'warn',
    'socks5 proxy warns (runtime cannot speak it)');
  const proxyCreds = await collect({
    env: envWith({ HTTPS_PROXY: 'http://user:s3cret@proxy.example.com:8080' }),
  });
  assert.equal(statusOf(proxyCreds, 'outbound-proxy'), 'ok');
  assert.ok(!JSON.stringify(proxyCreds).includes('s3cret'),
    'proxy credentials never appear in output');
  // PROXY_URL in the environment seeds the keystore and wins over the
  // standard variables at runtime — it must be reported, not direct mode.
  const proxyUrlOnly = await collect({
    env: envWith({ PROXY_URL: 'http://user:s3cret@proxy.example.com:8080' }),
  });
  assert.equal(statusOf(proxyUrlOnly, 'outbound-proxy'), 'ok',
    'valid env PROXY_URL is the effective proxy');
  assert.ok(messageOf(proxyUrlOnly, 'outbound-proxy').includes('PROXY_URL'));
  assert.ok(messageOf(proxyUrlOnly, 'outbound-proxy').includes('http://proxy.example.com:8080'));
  assert.ok(!JSON.stringify(proxyUrlOnly).includes('s3cret'),
    'PROXY_URL credentials never appear in output');
  const proxyUrlWins = await collect({
    env: envWith({ PROXY_URL: 'http://127.0.0.1:10809', HTTPS_PROXY: 'http://127.0.0.1:7890' }),
  });
  assert.equal(statusOf(proxyUrlWins, 'outbound-proxy'), 'ok');
  assert.ok(messageOf(proxyUrlWins, 'outbound-proxy').includes('http://127.0.0.1:10809'),
    'env PROXY_URL wins over HTTPS_PROXY');
  assert.ok(messageOf(proxyUrlWins, 'outbound-proxy').includes('HTTPS_PROXY'),
    'shadowed HTTPS_PROXY is named');
  const proxyUrlSocks = await collect({
    env: envWith({ PROXY_URL: 'socks5://127.0.0.1:1080', HTTPS_PROXY: 'http://127.0.0.1:7890' }),
  });
  assert.equal(statusOf(proxyUrlSocks, 'outbound-proxy'), 'warn',
    'invalid env PROXY_URL warns even when HTTPS_PROXY fallback works');
  assert.ok(messageOf(proxyUrlSocks, 'outbound-proxy').includes('PROXY_URL'));
  assert.ok(messageOf(proxyUrlSocks, 'outbound-proxy').includes('http://127.0.0.1:7890'),
    'warn still shows the fallback proxy');
  const proxyUrlBlank = await collect({ env: envWith({ PROXY_URL: '' }) });
  assert.equal(statusOf(proxyUrlBlank, 'outbound-proxy'), 'warn',
    'blank env PROXY_URL warns');

  // --- resumable (multipart) upload limits ----------------------------------
  assert.equal(statusOf(good, 'upload-multipart-limits'), 'info',
    'no multipart env is info (default total fits the fake disk)');
  const multipartOk = await collect({
    env: envWith({ UPLOAD_MULTIPART_MAX_BYTES: '4294967296', UPLOAD_MULTIPART_MAX_SESSIONS: '8' }),
  });
  assert.equal(statusOf(multipartOk, 'upload-multipart-limits'), 'ok',
    'valid multipart limits are ok');
  const multipartTypo = await collect({
    env: envWith({ UPLOAD_MULTIPART_MAX_BYTES: '4GB' }),
  });
  assert.equal(statusOf(multipartTypo, 'upload-multipart-limits'), 'warn',
    'typo in multipart total warns instead of silently restoring the default');
  assert.ok(messageOf(multipartTypo, 'upload-multipart-limits')
    .includes('UPLOAD_MULTIPART_MAX_BYTES'));
  const multipartBelowPerFile = await collect({
    env: envWith({ UPLOAD_MULTIPART_MAX_BYTES: '1073741824' }),
  });
  assert.equal(statusOf(multipartBelowPerFile, 'upload-multipart-limits'), 'warn',
    'multipart total below the per-file cap warns');
  const multipartAboveDisk = await collect({
    env: envWith({ UPLOAD_MULTIPART_MAX_BYTES: '21474836480' }),
  });
  assert.equal(statusOf(multipartAboveDisk, 'upload-multipart-limits'), 'warn',
    'multipart total above the free disk warns');

  // --- preview-derivative cache cap ---------------------------------------
  assert.equal(statusOf(good, 'preview-cache-limit'), 'info',
    'no preview cache env is info (512 MiB default fits the fake disk)');
  const previewCacheOk = await collect({
    env: envWith({ MEDIA_PREVIEW_MAX_BYTES: '1073741824' }),
  });
  assert.equal(statusOf(previewCacheOk, 'preview-cache-limit'), 'ok',
    'valid preview cache cap is ok');
  const previewCacheTypo = await collect({
    env: envWith({ MEDIA_PREVIEW_MAX_BYTES: '2GB' }),
  });
  assert.equal(statusOf(previewCacheTypo, 'preview-cache-limit'), 'warn',
    'typo in preview cache cap warns instead of silently restoring the default');
  assert.ok(messageOf(previewCacheTypo, 'preview-cache-limit')
    .includes('MEDIA_PREVIEW_MAX_BYTES'));
  const previewCacheSubByte = await collect({
    env: envWith({ MEDIA_PREVIEW_MAX_BYTES: '0.5' }),
  });
  assert.equal(statusOf(previewCacheSubByte, 'preview-cache-limit'), 'warn',
    'sub-byte preview cache cap warns (used to floor to a 0-byte cap)');
  const previewCacheTiny = await collect({
    env: envWith({ MEDIA_PREVIEW_MAX_BYTES: '1024' }),
  });
  assert.equal(statusOf(previewCacheTiny, 'preview-cache-limit'), 'warn',
    'tiny preview cache cap warns (constant eviction/regeneration)');
  const previewCacheAboveDisk = await collect({
    env: envWith({ MEDIA_PREVIEW_MAX_BYTES: '21474836480' }),
  });
  assert.equal(statusOf(previewCacheAboveDisk, 'preview-cache-limit'), 'warn',
    'preview cache cap above the free disk warns');

  // --- uploaded-asset directory (MEDIA_DIR) --------------------------------
  assert.equal(statusOf(good, 'media-dir'), 'info',
    'no MEDIA_DIR is info (default inside the data dir)');
  const mediaDirOk = await collect({
    env: envWith({ MEDIA_DIR: join(dataDir, 'assets') }),
  });
  assert.equal(statusOf(mediaDirOk, 'media-dir'), 'ok',
    'absolute MEDIA_DIR inside the data dir is ok');
  const mediaDirTilde = await collect({
    env: envWith({ MEDIA_DIR: '~/assets' }),
  });
  assert.equal(statusOf(mediaDirTilde, 'media-dir'), 'ok',
    '~/ MEDIA_DIR expands against HOME inside the data dir');
  const mediaDirRelative = await collect({
    env: envWith({ MEDIA_DIR: 'media/uploads' }),
  });
  assert.equal(statusOf(mediaDirRelative, 'media-dir'), 'warn',
    'relative MEDIA_DIR warns instead of silently falling back');
  assert.ok(messageOf(mediaDirRelative, 'media-dir').includes('MEDIA_DIR'));
  const mediaDirOutside = await collect({
    env: envWith({ MEDIA_DIR: join(root, 'outside-assets') }),
  });
  assert.equal(statusOf(mediaDirOutside, 'media-dir'), 'warn',
    'MEDIA_DIR outside the persistent volume warns in server mode');
  const mediaDirDefaultOutside = await collect({
    env: envWith({ OPENCHATCUT_DATA_DIR: undefined }),
  });
  assert.equal(statusOf(mediaDirDefaultOutside, 'media-dir'), 'warn',
    'unset MEDIA_DIR with the default outside the data dir warns in server mode');

  // --- boolean settings toggles ---------------------------------------------
  assert.equal(statusOf(good, 'settings-toggles'), 'info',
    'no toggles in env is info (defaults apply)');
  const togglesOff = await collect({
    env: envWith({ R2_ENABLED: 'false', R2_PRESIGN: 'off', TRANSCRIPTION_DIARIZATION: 'no' }),
  });
  assert.equal(statusOf(togglesOff, 'settings-toggles'), 'ok',
    'recognized off spellings are ok, not silently ignored');
  assert.ok(messageOf(togglesOff, 'settings-toggles').includes('R2_ENABLED مقفولة'),
    'effective off state is reported');
  const ackOn = await collect({ env: envWith({ ANTIGRAVITY_RISK_ACK: 'true' }) });
  assert.equal(statusOf(ackOn, 'settings-toggles'), 'ok', 'true risk ack is recognized');
  assert.ok(messageOf(ackOn, 'settings-toggles').includes('ANTIGRAVITY_RISK_ACK مفعّلة'));
  const toggleInvalid = await collect({ env: envWith({ R2_ENABLED: 'maybe' }) });
  assert.equal(statusOf(toggleInvalid, 'settings-toggles'), 'warn',
    'unrecognized toggle value warns instead of passing as configured');
  assert.ok(messageOf(toggleInvalid, 'settings-toggles').includes('R2_ENABLED=maybe'),
    'invalid toggle value is echoed (not a secret)');
  assert.ok(messageOf(toggleInvalid, 'settings-toggles').includes('مفعّلة'),
    'warn states the default that actually applies');
  const ackInvalid = await collect({ env: envWith({ EDGE_TTS_RISK_ACK: '2' }) });
  assert.equal(statusOf(ackInvalid, 'settings-toggles'), 'warn',
    'invalid default-off toggle also warns');
  assert.ok(messageOf(ackInvalid, 'settings-toggles').includes('مقفولة'),
    'default-off invalid value reports closed default');

  // --- enum provider settings ------------------------------------------------
  assert.equal(statusOf(good, 'provider-settings'), 'info',
    'no provider settings in env is info (defaults apply)');
  const providersValid = await collect({
    env: envWith({
      LLM_PROVIDER: 'OpenAI',
      PREFERRED_IMAGE_VENDOR: 'fal',
      PREFERRED_TRANSCRIPTION_PROVIDER: 'local',
    }),
  });
  assert.equal(statusOf(providersValid, 'provider-settings'), 'ok',
    'valid provider values are ok');
  assert.ok(messageOf(providersValid, 'provider-settings').includes('LLM_PROVIDER=openai'),
    'LLM_PROVIDER reported in its effective lowercased spelling');
  assert.ok(messageOf(providersValid, 'provider-settings').includes('PREFERRED_IMAGE_VENDOR=fal'));
  const providersInvalid = await collect({
    env: envWith({ LLM_PROVIDER: 'chatgpt', PREFERRED_IMAGE_VENDOR: 'bogus-vendor' }),
  });
  assert.equal(statusOf(providersInvalid, 'provider-settings'), 'warn',
    'unknown provider values warn instead of passing as configured');
  assert.ok(messageOf(providersInvalid, 'provider-settings').includes('LLM_PROVIDER=chatgpt'),
    'invalid LLM provider is echoed (not a secret)');
  assert.ok(messageOf(providersInvalid, 'provider-settings').includes('Unsupported LLM provider'),
    'warn states the request-time failure that actually applies');
  assert.ok(messageOf(providersInvalid, 'provider-settings').includes('anthropic'),
    'warn states the silent fallback other readers use');
  assert.ok(messageOf(providersInvalid, 'provider-settings').includes('PREFERRED_IMAGE_VENDOR=bogus-vendor'),
    'invalid preferred vendor is echoed (not a secret)');
  assert.ok(messageOf(providersInvalid, 'provider-settings').includes('fal/gpt-image-2'),
    'warn lists the valid values');
  const preferredCase = await collect({ env: envWith({ PREFERRED_VOICE_VENDOR: 'ElevenLabs' }) });
  assert.equal(statusOf(preferredCase, 'provider-settings'), 'warn',
    'differently-cased preferred vendor warns (readers compare exact strings)');

  // --- provider base URLs ------------------------------------------------------
  assert.equal(statusOf(good, 'provider-base-urls'), 'info',
    'no base URLs in env is info (built-in defaults apply)');
  const baseUrlsValid = await collect({
    env: envWith({
      LLM_OPENAI_BASE_URL: 'https://api.openai.com/v1',
      LLM_OLLAMA_BASE_URL: 'http://localhost:11434/v1',
      ATLASCLOUD_API_BASE: 'https://api.atlascloud.ai/api/v1',
    }),
  });
  assert.equal(statusOf(baseUrlsValid, 'provider-base-urls'), 'ok',
    'valid base URLs (incl. http localhost) are ok');
  assert.ok(messageOf(baseUrlsValid, 'provider-base-urls').includes('(3)'),
    'ok reports how many are configured');
  assert.ok(!messageOf(baseUrlsValid, 'provider-base-urls').includes('api.openai.com'),
    'values are never echoed (not all names are non-secret)');
  const baseUrlsInvalid = await collect({
    env: envWith({
      LLM_OPENAI_BASE_URL: 'api.openai.com',
      ELEVENLABS_BASE_URL: 'htps://api.elevenlabs.io',
      WAVESPEED_BASE_URL: 'https://user:secretpass@api.wavespeed.ai',
    }),
  });
  assert.equal(statusOf(baseUrlsInvalid, 'provider-base-urls'), 'warn',
    'scheme-less / typo-scheme / credentialed base URLs warn in one check');
  const baseUrlWarn = messageOf(baseUrlsInvalid, 'provider-base-urls');
  assert.ok(baseUrlWarn.includes('LLM_OPENAI_BASE_URL'), 'warn names the scheme-less var');
  assert.ok(baseUrlWarn.includes('ELEVENLABS_BASE_URL'), 'warn names the typo-scheme var');
  assert.ok(baseUrlWarn.includes('WAVESPEED_BASE_URL'), 'warn names the credentialed var');
  assert.ok(!baseUrlWarn.includes('secretpass'), 'embedded credentials are never printed');
  assert.ok(!baseUrlWarn.includes('api.openai.com'), 'invalid values are not echoed either');
  assert.ok(baseUrlWarn.includes('وقت الاستخدام'), 'warn states the use-time failure');

  // --- agent import roots: typo/relative/root entries warn, valid ok -------
  assert.equal(statusOf(good, 'agent-import-roots'), 'info',
    'unset import roots is info (routes refuse until configured)');
  const rootsValid = await collect({
    env: envWith({ AGENT_IMPORT_ROOTS: `${dataDir},${homeDir}` }),
  });
  assert.equal(statusOf(rootsValid, 'agent-import-roots'), 'ok',
    'existing absolute directories are ok');
  assert.equal(rootsValid.summary.warn, 0, 'valid import roots add no warning');
  const rootsBad = await collect({
    env: envWith({
      AGENT_IMPORT_ROOTS: `${join(root, 'no-such-dir')},relative/stock,/,${fakeFont},${dataDir},${dataDir}`,
    }),
  });
  assert.equal(statusOf(rootsBad, 'agent-import-roots'), 'warn',
    'missing/relative/filesystem-root/file/duplicate roots warn in one check');
  const rootsWarn = messageOf(rootsBad, 'agent-import-roots');
  assert.ok(rootsWarn.includes('no-such-dir'), 'warn names the missing root');
  assert.ok(rootsWarn.includes('relative/stock'), 'warn names the relative root');
  assert.ok(rootsWarn.includes('جذر نظام الملفات'), 'warn calls out the filesystem root');
  assert.ok(rootsWarn.includes('مش مجلد'), 'warn calls out the file entry');
  assert.ok(rootsWarn.includes('مكرر'), 'warn calls out the duplicate');
  assert.ok(rootsWarn.includes('3 من 6'), 'warn reports usable count (root + data dir)');
  const rootsBlank = await collect({ env: envWith({ AGENT_IMPORT_ROOTS: '  ' }) });
  assert.equal(statusOf(rootsBlank, 'agent-import-roots'), 'warn',
    'blank import roots warn instead of passing as configured');

  console.log('server-preflight.verify: all checks passed ✓');
} finally {
  await rm(root, { recursive: true, force: true });
}
