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

/**
 * Prefer explicit overrides for developers who need a custom FFmpeg build.
 * Packaged desktop builds fall back to the platform binaries shipped through
 * production dependencies, so media import does not depend on the user's PATH.
 */
export function ffmpegBin(): string {
  // The static binary is fetched by an install script; a copied/zipped tree
  // may carry the package without the binary. Fall back to PATH instead of
  // returning a path that cannot spawn.
  const bundled = ffmpegStatic ? unpackedPath(ffmpegStatic) : null;
  return process.env.OPENCHATCUT_FFMPEG
    ?? process.env.FFMPEG_PATH
    ?? (bundled && existsSync(bundled) ? bundled : null)
    ?? 'ffmpeg';
}

export function ffprobeBin(): string {
  const bundled = ffprobeInstaller.path ? unpackedPath(ffprobeInstaller.path) : null;
  return process.env.OPENCHATCUT_FFPROBE
    ?? process.env.FFPROBE_PATH
    ?? (bundled && existsSync(bundled) ? bundled : null)
    ?? 'ffprobe';
}

/**
 * whisper.cpp CLI used by the desktop native-ASR worker (Metal/CPU). Dev and
 * packaged builds resolve from public/whisper-cli/<platform>/ (provisioned by
 * scripts/sync-whisper-cli.mjs and shipped through extraResources); an
 * explicit override wins for locally compiled binaries.
 */
export function whisperCliBin(): string {
  const override = process.env.OPENCHATCUT_WHISPER_CLI;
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
