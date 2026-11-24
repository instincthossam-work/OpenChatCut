import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, resolve, sep } from 'node:path';
import { unpackedPath } from '../media-binaries';

const VERSION_TIMEOUT_MS = 10_000;
const VERSION_OUTPUT_LIMIT = 16 * 1024;

export const MINIMUM_ANTIGRAVITY_VERSION = '1.0.0';

export interface AntigravityInstallation {
  readonly installed: boolean;
  readonly supported: boolean;
  readonly path: string | null;
  readonly version: string | null;
}

function executableNames(name = 'agy'): string[] {
  if (process.platform !== 'win32' || /\.exe$/i.test(name)) return [name];
  return /\.(?:cmd|bat)$/i.test(name) ? [] : [`${name}.exe`];
}

function pathCandidates(name: string): string[] {
  const entries = (process.env.PATH ?? '').split(delimiter).filter(Boolean);
  return entries.flatMap((entry) => executableNames(name).map((file) => join(entry, file)));
}

function configuredCandidates(): string[] {
  const configured = process.env.OPENCHATCUT_ANTIGRAVITY_PATH?.trim();
  if (!configured) return [];
  if (isAbsolute(configured) || configured.includes(sep) || configured.includes('/')) {
    return [resolve(configured)];
  }
  return pathCandidates(configured);
}

function commonCandidates(): string[] {
  const home = homedir();
  if (process.platform === 'win32') {
    return [
      process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'agy', 'bin', 'agy.exe') : '',
      process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Programs', 'agy', 'bin', 'agy.exe') : '',
      process.env.USERPROFILE ? join(process.env.USERPROFILE, '.local', 'bin', 'agy.exe') : '',
      process.env.USERPROFILE ? join(process.env.USERPROFILE, 'AppData', 'Local', 'agy', 'bin', 'agy.exe') : '',
      join(home, '.local', 'bin', 'agy.exe'),
    ].filter(Boolean);
  }
  return [
    join(home, '.local', 'bin', 'agy'),
    join(home, '.npm-global', 'bin', 'agy'),
    '/opt/homebrew/bin/agy',
    '/usr/local/bin/agy',
    '/usr/bin/agy',
  ];
}

async function executable(candidate: string, platform: NodeJS.Platform): Promise<boolean> {
  if (platform === 'win32' && !/\.exe$/i.test(candidate)) return false;
  try {
    const info = await stat(candidate);
    if (!info.isFile()) return false;
    if (platform !== 'win32') await access(candidate, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function resolveAntigravityCli(): Promise<string | null> {
  const candidates = [
    ...configuredCandidates(),
    ...pathCandidates('agy'),
    ...commonCandidates(),
  ];
  return selectAntigravityExecutable(candidates);
}

export async function selectAntigravityExecutable(
  candidates: readonly string[],
  platform: NodeJS.Platform = process.platform,
): Promise<string | null> {
  const unique = [...new Set(candidates.map(unpackedPath))];
  const checks = await Promise.all(unique.map(async (candidate) => ({
    candidate,
    executable: await executable(candidate, platform),
  })));
  return checks.find((check) => check.executable)?.candidate ?? null;
}

function parseVersion(output: string): string | null {
  const match = output.match(/\b(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)\b/);
  return match?.[1] ?? null;
}

function versionParts(version: string): readonly number[] {
  return version.split(/[.+-]/, 3).map((part) => Number.parseInt(part, 10));
}

export function isSupportedAntigravityVersion(version: string | null): boolean {
  if (!version) return false;
  const actual = versionParts(version);
  const minimum = versionParts(MINIMUM_ANTIGRAVITY_VERSION);
  for (let index = 0; index < minimum.length; index += 1) {
    if (actual[index] !== minimum[index]) return (actual[index] ?? 0) > (minimum[index] ?? 0);
  }
  return true;
}

async function readVersion(path: string): Promise<string | null> {
  const { promise, resolve: settle } = Promise.withResolvers<string | null>();
  execFile(path, ['--version'], {
    encoding: 'utf8',
    timeout: VERSION_TIMEOUT_MS,
    maxBuffer: VERSION_OUTPUT_LIMIT,
    windowsHide: true,
  }, (error, stdout, stderr) => {
    settle(error ? null : parseVersion(`${stdout}\n${stderr}`));
  });
  return promise;
}

export async function inspectAntigravityInstallation(): Promise<AntigravityInstallation> {
  const path = await resolveAntigravityCli();
  if (!path) return { installed: false, supported: false, path: null, version: null };
  const version = await readVersion(path);
  return { installed: true, supported: isSupportedAntigravityVersion(version), path, version };
}
