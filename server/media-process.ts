import {
  spawn,
  type ChildProcess,
  type ChildProcessWithoutNullStreams,
  type SpawnOptions,
  type SpawnOptionsWithStdioTuple,
  type SpawnOptionsWithoutStdio,
  type StdioNull,
  type StdioPipe,
} from 'node:child_process';
import { availableParallelism, constants, setPriority } from 'node:os';

export const FFMPEG_THREADS_ENV = 'OPENCHATCUT_FFMPEG_THREADS';

export type FfmpegThreadsEnvState = 'unset' | 'valid' | 'invalid' | 'clamped';

export interface FfmpegThreadsEnvResolution {
  readonly envName: string;
  readonly state: FfmpegThreadsEnvState;
  /** Thread count ffmpeg will actually get, after fallback/clamp. */
  readonly effective: number;
  /** Default when unset/invalid: ceil(75% of cores), at least 1. */
  readonly defaultValue: number;
  /** Core count the resolution was computed against. */
  readonly cores: number;
  /** Floored numeric request when the raw value was a finite number >= 1. */
  readonly requested?: number;
}

/**
 * Resolve the ffmpeg thread cap from the environment — the single source
 * of truth for both ffmpegThreadCount and the server preflight
 * (server/server-preflight.ts), following the resolveHttpTimeoutsEnv
 * pattern (server/http-timeouts.ts). Runtime behaviour is unchanged from
 * the original inline parse: a finite override >= 1 is floored and capped
 * at the core count; unset, empty, non-numeric, non-finite or < 1 values
 * fall back to ceil(75% of cores) — the state just makes that
 * fallback/clamp visible instead of silent.
 */
export function resolveFfmpegThreadsEnv(
  cores: number = availableParallelism(),
  env: NodeJS.ProcessEnv = process.env,
): FfmpegThreadsEnvResolution {
  const defaultValue = Math.max(1, Math.ceil(cores * 0.75));
  const base = { envName: FFMPEG_THREADS_ENV, defaultValue, cores };
  const raw = env[FFMPEG_THREADS_ENV];
  if (!raw?.trim()) return { ...base, state: 'unset', effective: defaultValue };
  const override = Number(raw);
  if (!Number.isFinite(override) || override < 1) {
    return { ...base, state: 'invalid', effective: defaultValue };
  }
  const requested = Math.floor(override);
  const effective = Math.max(1, Math.min(requested, Math.max(1, cores)));
  return {
    ...base,
    state: requested > Math.max(1, cores) ? 'clamped' : 'valid',
    effective,
    requested,
  };
}

/** Cap ffmpeg worker threads so a single encode cannot saturate the whole
 * machine and starve the editor or other Node/Electron applications. */
export function ffmpegThreadCount(cores: number = availableParallelism()): number {
  return resolveFfmpegThreadsEnv(cores).effective;
}

/** Codec-scoped thread option. Place it in each input or output option group
 * that should be capped; an option before `-i` does not limit output encoders. */
export function ffmpegThreadArgs(cores: number = availableParallelism()): string[] {
  return ['-threads', String(ffmpegThreadCount(cores))];
}

/**
 * Spawn a media tool (ffmpeg/ffprobe) at below-normal OS priority so import,
 * normalization, preview derivatives and export never compete with the user's
 * foreground applications for CPU time. Best-effort on every platform.
 */
export function spawnMediaProcess(
  command: string,
  args: string[],
  options: SpawnOptionsWithoutStdio,
): ChildProcessWithoutNullStreams;
export function spawnMediaProcess(
  command: string,
  args: string[],
  options: SpawnOptionsWithStdioTuple<StdioNull, StdioPipe, StdioPipe>,
): ChildProcessWithoutNullStreams;
export function spawnMediaProcess(
  command: string,
  args: string[],
  options: SpawnOptionsWithStdioTuple<StdioNull, StdioNull, StdioPipe>,
): ChildProcessWithoutNullStreams;
export function spawnMediaProcess(
  command: string,
  args: string[],
  options: SpawnOptions,
): ChildProcess;
export function spawnMediaProcess(
  command: string,
  args: string[],
  options: SpawnOptions = {},
): ChildProcess {
  const child = spawn(command, args, options);
  if (child.pid !== undefined) {
    try {
      setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL);
    } catch {
      // Priority adjustment is best-effort; the child still runs.
    }
  }
  return child;
}
