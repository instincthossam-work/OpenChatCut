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

/**
 * whisper.cpp CLI used by the desktop native-ASR worker (Metal/CPU). Dev and
 * packaged builds resolve from public/whisper-cli/<platform>/ (provisioned by
 * scripts/sync-whisper-cli.mjs and shipped through extraResources); an
 * explicit override wins for locally compiled binaries.
 */
export function whisperCliBin(): string {
  const override = process.env.OPENCHATCUT_WHISPER_CLI?.trim();
  if (override) return override;
  const platformKey = `${process.platform}-${process.arch}`;
  const suffix = process.platform === 'win32' ? '.exe' : '';
  const relative = join('whisper-cli', platformKey, `whisper-cli${suffix}`);
  const candidates = [
    join(import.meta.dirname, '..', 'public', relative),
    join(process.resourcesPath ?? '', 'dist', relative),
    join(process.resourcesPath ?? '', relative),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return join(candidates[0]!);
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
