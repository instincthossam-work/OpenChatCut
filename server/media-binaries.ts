import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { join, sep } from 'node:path';

const require = createRequire(import.meta.url);
const ffmpegStatic = require('ffmpeg-static') as string | null;
const ffprobeInstaller = require('@ffprobe-installer/ffprobe') as { path?: string };

const ASAR_SEGMENT = `${sep}app.asar${sep}`;
const UNPACKED_SEGMENT = `${sep}app.asar.unpacked${sep}`;

/**
 * The on-disk twin of a path inside the packaged app archive.
 *
 * Electron's fs shim reads files inside app.asar transparently, but nothing can be
 * executed or dlopen'ed from there: spawn needs a real file. electron-builder keeps the
 * modules listed in asarUnpack as real files under app.asar.unpacked with the same
 * layout, so a resolved path is rewritten to that twin when it exists. Dev builds and
 * paths outside the archive come back unchanged.
 */
export function unpackedPath(path: string): string {
  const index = path.indexOf(ASAR_SEGMENT);
  if (index < 0) return path;
  const twin = `${path.slice(0, index)}${UNPACKED_SEGMENT}${path.slice(index + ASAR_SEGMENT.length)}`;
  return existsSync(twin) ? twin : path;
}

export type MediaBinaryName = 'ffmpeg' | 'ffprobe';

export interface MediaBinaryEnvResolution {
  /** Effective binary path/name the runtime will spawn. Never blank. */
  readonly bin: string;
  readonly source: 'env' | 'legacy-env' | 'bundled' | 'path';
  /**
   * Override variables that were set but blank/whitespace-only. They are
   * ignored (a blank variable in a Coolify/Docker env form must not shadow
   * the bundled binary), and callers like server:check surface them.
   */
  readonly blankOverrideVars: readonly string[];
}

/**
 * Resolve a media binary exactly as the runtime spawns it — the single
 * source of truth shared by ffmpegBin/ffprobeBin and server:check.
 *
 * Prefer explicit overrides for developers who need a custom FFmpeg build.
 * Packaged desktop builds fall back to the platform binaries shipped through
 * production dependencies, so media import does not depend on the user's PATH.
 * Blank/whitespace overrides count as unset: with `??` an empty
 * OPENCHATCUT_FFMPEG used to win and every spawn failed on '' while
 * server:check (which trims) reported the binary healthy.
 */
export function resolveMediaBinaryEnv(
  name: MediaBinaryName,
  env: Record<string, string | undefined> = process.env,
): MediaBinaryEnvResolution {
  const overrideVar = name === 'ffmpeg' ? 'OPENCHATCUT_FFMPEG' : 'OPENCHATCUT_FFPROBE';
  const legacyVar = name === 'ffmpeg' ? 'FFMPEG_PATH' : 'FFPROBE_PATH';
  const blankOverrideVars: string[] = [];
  for (const [varName, source] of [[overrideVar, 'env'], [legacyVar, 'legacy-env']] as const) {
    const raw = env[varName];
    if (raw === undefined) continue;
    const trimmed = raw.trim();
    if (trimmed) return { bin: trimmed, source, blankOverrideVars };
    blankOverrideVars.push(varName);
  }
  // The static binary is fetched by an install script; a copied/zipped tree
  // may carry the package without the binary. Fall back to PATH instead of
  // returning a path that cannot spawn.
  const bundledRaw = name === 'ffmpeg' ? ffmpegStatic : ffprobeInstaller.path;
  const bundled = bundledRaw ? unpackedPath(bundledRaw) : null;
  if (bundled && existsSync(bundled)) return { bin: bundled, source: 'bundled', blankOverrideVars };
  return { bin: name, source: 'path', blankOverrideVars };
}

export function ffmpegBin(): string {
  return resolveMediaBinaryEnv('ffmpeg').bin;
}

export function ffprobeBin(): string {
  return resolveMediaBinaryEnv('ffprobe').bin;
}

export const WHISPER_CLI_ENV = 'OPENCHATCUT_WHISPER_CLI';

export interface WhisperCliEnvResolution {
  readonly envName: typeof WHISPER_CLI_ENV;
  readonly state: 'unset' | 'blank' | 'configured';
  /** Raw configured value, when state is 'configured' or 'blank'. */
  readonly requested?: string;
  /** What whisperCliBin() returns: the trimmed override, else the bundled
   *  candidate (the first existing one, or the first candidate when none
   *  exists — that missing path is what ASR would fail to spawn). */
  readonly effective: string;
  /** The bundled candidate the default resolves to (same as effective when
   *  no override is configured). */
  readonly bundled: string;
  /** Whether that bundled candidate actually exists on disk. */
  readonly bundledExists: boolean;
}

/** Bundled whisper-cli candidates, in runtime order. Dev and packaged
 *  builds resolve from public/whisper-cli/<platform>/ (provisioned by
 *  scripts/sync-whisper-cli.mjs and shipped through extraResources). */
function whisperCliCandidates(): string[] {
  const platformKey = `${process.platform}-${process.arch}`;
  const suffix = process.platform === 'win32' ? '.exe' : '';
  const relative = join('whisper-cli', platformKey, `whisper-cli${suffix}`);
  return [
    join(import.meta.dirname, '..', 'public', relative),
    join(process.resourcesPath ?? '', 'dist', relative),
    join(process.resourcesPath ?? '', relative),
  ];
}

/**
 * Single source of truth for OPENCHATCUT_WHISPER_CLI between the ASR
 * runtime and server:check, so the preflight reports the binary local
 * transcription would really spawn. Behavior is unchanged from the old
 * whisperCliBin: the override is trimmed, a blank/whitespace-only value
 * counts as unset and falls back to the bundled candidates in the same
 * order, and when no bundled candidate exists the first candidate is
 * returned as-is (a path that cannot spawn). The only new surface is
 * reporting: state/requested/bundledExists let server:check warn about
 * a blank override, a mistyped path, or a missing bundled binary
 * instead of all three surfacing only at transcription time. A clean
 * configured value resolves literally, exactly as before.
 * `candidates` is injectable for tests; the runtime uses the default.
 */
export function resolveWhisperCliEnv(
  env: Readonly<Record<string, string | undefined>> = process.env,
  candidates: readonly string[] = whisperCliCandidates(),
): WhisperCliEnvResolution {
  const bundled = candidates.find((candidate) => existsSync(candidate)) ?? candidates[0] ?? '';
  const bundledExists = bundled !== '' && existsSync(bundled);
  const raw = env[WHISPER_CLI_ENV];
  if (raw === undefined) {
    return { envName: WHISPER_CLI_ENV, state: 'unset', effective: bundled, bundled, bundledExists };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      envName: WHISPER_CLI_ENV, state: 'blank', requested: raw,
      effective: bundled, bundled, bundledExists,
    };
  }
  return {
    envName: WHISPER_CLI_ENV, state: 'configured', requested: raw,
    effective: trimmed, bundled, bundledExists,
  };
}

/**
 * whisper.cpp CLI used by the desktop native-ASR worker (Metal/CPU). An
 * explicit OPENCHATCUT_WHISPER_CLI override wins for locally compiled
 * binaries; see resolveWhisperCliEnv for the exact rules.
 */
export function whisperCliBin(): string {
  return resolveWhisperCliEnv().effective;
}


export interface MediaBinaryCheck {
  readonly name: 'ffmpeg' | 'ffprobe';
  readonly bin: string;
  readonly ok: boolean;
  readonly version?: string;
  readonly error?: string;
  /** Actionable fix shown to the user/agent when the binary cannot spawn. */
  readonly hint?: string;
}

function binaryHint(name: 'ffmpeg' | 'ffprobe', bin: string, cause: string): string {
  const envVar = name === 'ffmpeg' ? 'OPENCHATCUT_FFMPEG' : 'OPENCHATCUT_FFPROBE';
  const chmod = process.platform === 'win32' ? '' : `, restore its executable bit (chmod +x "${bin}")`;
  return `${name} cannot run (${bin}): ${cause}. Media import/export need a working ${name}. `
    + `Fix: reinstall dependencies so the bundled binary is fetched${chmod}, `
    + `install ${name} on PATH, or set ${envVar} to a working ${name} executable, then restart.`;
}

/** Spawn `<bin> -version` once; resolves (never rejects) with ok/version or an actionable hint. */
export function checkMediaBinary(
  name: 'ffmpeg' | 'ffprobe',
  bin: string,
  timeoutMs = 5_000,
): Promise<MediaBinaryCheck> {
  return new Promise((resolveCheck) => {
    let settled = false;
    const done = (check: MediaBinaryCheck) => { if (!settled) { settled = true; resolveCheck(check); } };
    let child;
    try {
      child = spawn(bin, ['-version'], { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      const cause = error instanceof Error ? error.message : String(error);
      done({ name, bin, ok: false, error: cause, hint: binaryHint(name, bin, cause) });
      return;
    }
    let out = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      const cause = `timed out after ${timeoutMs}ms`;
      done({ name, bin, ok: false, error: cause, hint: binaryHint(name, bin, cause) });
    }, timeoutMs);
    child.stdout?.on('data', (chunk) => { out += chunk; });
    child.stderr?.on('data', (chunk) => { out += chunk; });
    child.on('error', (error) => {
      clearTimeout(timer);
      done({ name, bin, ok: false, error: error.message, hint: binaryHint(name, bin, error.message) });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      const firstLine = out.split('\n').find((line) => line.trim())?.trim();
      if (code === 0 && firstLine) done({ name, bin, ok: true, version: firstLine });
      else {
        const cause = firstLine ?? `exited with code ${code ?? 'unknown'}`;
        done({ name, bin, ok: false, error: cause, hint: binaryHint(name, bin, cause) });
      }
    });
  });
}

export async function checkMediaBinaries(
  bins: { ffmpeg?: string; ffprobe?: string } = {},
): Promise<MediaBinaryCheck[]> {
  return Promise.all([
    checkMediaBinary('ffmpeg', bins.ffmpeg ?? ffmpegBin()),
    checkMediaBinary('ffprobe', bins.ffprobe ?? ffprobeBin()),
  ]);
}

let selfCheckPromise: Promise<MediaBinaryCheck[]> | null = null;

/**
 * Startup self-check (cached per process): verifies the resolved ffmpeg/ffprobe
 * actually spawn — a copied/zipped tree can carry them without the executable
 * bit or the binary at all, which otherwise surfaces only as a failed import.
 * Non-fatal: logs an actionable warning, never blocks server startup.
 */
export function logMediaBinarySelfCheck(
  logger: Pick<Console, 'warn' | 'log'> = console,
): Promise<MediaBinaryCheck[]> {
  selfCheckPromise ??= checkMediaBinaries().then((checks) => {
    for (const check of checks) {
      if (check.ok) logger.log(`[OpenChatCut] ${check.name} OK: ${check.version} (${check.bin})`);
      else logger.warn(`[OpenChatCut] WARNING: ${check.hint}`);
    }
    return checks;
  }).catch(() => []);
  return selfCheckPromise;
}

/** Actionable hint for a spawn failure seen on the import path, or '' if unrelated. */
export function mediaBinarySpawnHint(message: string): string {
  const match = message.match(/spawn\s+(\S+)\s+(EACCES|ENOENT|EPERM)/);
  if (!match) return '';
  const bin = match[1]!;
  const name = bin.includes('ffprobe') ? 'ffprobe' : 'ffmpeg';
  return ` Hint: ${binaryHint(name, bin, match[2]!)}`;
}
