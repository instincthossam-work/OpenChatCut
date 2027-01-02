// Filesystem paths the headless render pipeline is pointed at from the
// environment: the browser executable, the prebuilt serve bundle, and the
// two compositor binaries directories (stock + hardware mirror). The
// packaged desktop app sets all four at startup (desktop/packaged-runtime.ts);
// on a server they come from a Coolify/Docker env form, where a stray space
// or a mistyped path used to pass through verbatim and only fail at export
// time — opening the browser, relinking uploads into the bundle, or
// spawning the compositor — with no signal anywhere before that.
//
// One deliberate, bounded behaviour change versus the old verbatim reads
// (`process.env.X || undefined/null`): the value is trimmed and a leading
// `~/` expands against the home directory, exactly like MEDIA_DIR
// (server/media-dir-env.ts). Both only rescue values that were already
// broken — a path with surrounding spaces never existed, and `~/…` was
// taken literally — while a clean absolute path resolves byte-for-byte as
// before. Blank/whitespace-only now counts as unset (it used to be truthy,
// so a blank hardware binaries dir even won over the stock directory).
//
// Keep this module dependency-free (bare `node` runs its verify, and
// server:check imports it without dragging in the render pipeline). Every
// resolver reads the environment on each call, never once at import: the
// packaged runtime sets these variables after modules load.
import { homedir } from 'node:os';
import { isAbsolute } from 'node:path';

export const BROWSER_EXECUTABLE_ENV = 'CC_BROWSER_EXECUTABLE';
export const REMOTION_BUNDLE_ENV = 'CC_REMOTION_BUNDLE';
export const REMOTION_BINARIES_DIR_ENV = 'CC_REMOTION_BINARIES_DIR';
export const REMOTION_HARDWARE_BINARIES_DIR_ENV = 'CC_REMOTION_HARDWARE_BINARIES_DIR';

/**
 * One render path variable as server:check reports it: the same effective
 * path the runtime spawns with, plus whether the set value was blank
 * (ignored, like unset) or relative (honoured, but resolved against the
 * process cwd, so it moves with the launch directory). Never throws.
 *
 * @param {string} envName
 * @param {string | undefined} override raw configured value
 * @param {string} [homeDir] directory `~/` expands against
 * @returns {{ envName: string, state: 'unset' | 'blank' | 'configured',
 *   requested: string | null, effective: string | null, relative: boolean }}
 */
export function resolveRenderPathEnv(envName, override, homeDir = homedir()) {
  if (override === undefined) {
    return { envName, state: 'unset', requested: null, effective: null, relative: false };
  }
  const configured = override.trim();
  if (configured === '') {
    return { envName, state: 'blank', requested: override, effective: null, relative: false };
  }
  const effective = configured === '~'
    ? homeDir
    : configured.replace(/^~(?=\/)/, homeDir);
  return {
    envName,
    state: 'configured',
    requested: override,
    effective,
    relative: !isAbsolute(effective),
  };
}

/**
 * @param {{ override?: string | undefined, homeDir?: string }} [options]
 */
export function resolveBrowserExecutableEnv({
  override = process.env.CC_BROWSER_EXECUTABLE,
  homeDir,
} = {}) {
  return resolveRenderPathEnv(BROWSER_EXECUTABLE_ENV, override, homeDir);
}

/**
 * @param {{ override?: string | undefined, homeDir?: string }} [options]
 */
export function resolveRemotionBundleEnv({
  override = process.env.CC_REMOTION_BUNDLE,
  homeDir,
} = {}) {
  return resolveRenderPathEnv(REMOTION_BUNDLE_ENV, override, homeDir);
}

/**
 * @param {{ override?: string | undefined, homeDir?: string }} [options]
 */
export function resolveBinariesDirectoryEnv({
  override = process.env.CC_REMOTION_BINARIES_DIR,
  homeDir,
} = {}) {
  return resolveRenderPathEnv(REMOTION_BINARIES_DIR_ENV, override, homeDir);
}

/**
 * The hardware mirror variable on its own (no stock fallback — that is
 * resolveHardwareBinariesDirectory's job), so server:check can tell
 * "not set, uses the stock directory" apart from a configured mirror.
 *
 * @param {{ override?: string | undefined, homeDir?: string }} [options]
 */
export function resolveHardwareBinariesDirectoryEnv({
  override = process.env.CC_REMOTION_HARDWARE_BINARIES_DIR,
  homeDir,
} = {}) {
  return resolveRenderPathEnv(REMOTION_HARDWARE_BINARIES_DIR_ENV, override, homeDir);
}

/**
 * Browser executable for the headless render; undefined = Remotion finds
 * or downloads its own browser.
 *
 * @param {{ override?: string | undefined, homeDir?: string }} [options]
 * @returns {string | undefined}
 */
export function resolveBrowserExecutable(options = {}) {
  return resolveBrowserExecutableEnv(options).effective ?? undefined;
}

/**
 * Prebuilt serve bundle directory; undefined = webpack builds one into the
 * OS temp dir. A configured bundle is never deleted by disposeServeBundle.
 *
 * @param {{ override?: string | undefined, homeDir?: string }} [options]
 * @returns {string | undefined}
 */
export function resolveRemotionBundle(options = {}) {
  return resolveRemotionBundleEnv(options).effective ?? undefined;
}

/**
 * Stock compositor binaries directory; null = Remotion resolves the
 * @remotion/compositor package itself (dev behaviour).
 *
 * @param {{ override?: string | undefined, homeDir?: string }} [options]
 * @returns {string | null}
 */
export function resolveBinariesDirectory(options = {}) {
  return resolveBinariesDirectoryEnv(options).effective;
}

/**
 * Binaries directory for the direct hardware attempt: its own mirror when
 * configured, otherwise the stock directory (which may itself be null).
 *
 * @param {{ override?: string | undefined, stockOverride?: string | undefined,
 *   homeDir?: string }} [options]
 * @returns {string | null}
 */
export function resolveHardwareBinariesDirectory({
  override = process.env.CC_REMOTION_HARDWARE_BINARIES_DIR,
  stockOverride = process.env.CC_REMOTION_BINARIES_DIR,
  homeDir,
} = {}) {
  return resolveHardwareBinariesDirectoryEnv({ override, homeDir }).effective
    ?? resolveBinariesDirectoryEnv({ override: stockOverride, homeDir }).effective;
}
