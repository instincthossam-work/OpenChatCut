// Renderer GL backend for the headless server render. Default angle (Metal
// on macOS, D3D on Windows); Linux prefers angle-egl (works without X11).
// CC_RENDER_GL overrides for diagnosis or GPU-less machines ('swangle'
// forces software).
//
// The override match is EXACT — no trim, no case folding — so a value
// pasted into a Coolify/Docker env form with a stray space or capital
// (' swangle', 'SWANGLE') used to fall back to the platform default with
// no signal anywhere, and the diagnosis switch silently did nothing.
// resolveRenderGlEnv reports that state so server:check can warn, while
// resolveRenderGlBackend keeps the runtime semantics byte-for-byte.
//
// Keep this module dependency-free (bare `node` runs its verify, and
// server:check imports it without dragging in the render pipeline).

export const RENDER_GL_ENV = 'CC_RENDER_GL';

/** @type {readonly string[]} */
export const RENDER_GL_BACKENDS = Object.freeze(
  ['angle', 'angle-egl', 'egl', 'vulkan', 'swangle', 'null'],
);

/**
 * @param {{ platform?: string, override?: string | undefined }} [options]
 * @returns {string}
 */
export function resolveRenderGlBackend({
  platform = process.platform,
  override = process.env.CC_RENDER_GL,
} = {}) {
  if (override && RENDER_GL_BACKENDS.includes(override)) return override;
  return platform === 'linux' ? 'angle-egl' : 'angle';
}

/**
 * The CC_RENDER_GL override as server:check reports it: same effective
 * backend the runtime spawns with, plus whether the set value was blank
 * or unknown (both silently ignored at runtime). Never throws.
 *
 * @param {{ platform?: string, override?: string | undefined }} [options]
 * @returns {{ envName: string, state: 'unset' | 'blank' | 'valid' | 'invalid',
 *   requested: string | null, effective: string }}
 */
export function resolveRenderGlEnv({
  platform = process.platform,
  override = process.env.CC_RENDER_GL,
} = {}) {
  const effective = resolveRenderGlBackend({ platform, override });
  if (override === undefined) {
    return { envName: RENDER_GL_ENV, state: 'unset', requested: null, effective };
  }
  if (override.trim() === '') {
    return { envName: RENDER_GL_ENV, state: 'blank', requested: override, effective };
  }
  if (!RENDER_GL_BACKENDS.includes(override)) {
    return { envName: RENDER_GL_ENV, state: 'invalid', requested: override, effective };
  }
  return { envName: RENDER_GL_ENV, state: 'valid', requested: override, effective };
}
