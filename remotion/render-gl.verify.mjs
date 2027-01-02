// node remotion/render-gl.verify.mjs
import assert from 'node:assert/strict';
import {
  RENDER_GL_BACKENDS,
  resolveRenderGlBackend,
  resolveRenderGlEnv,
} from './render-gl.mjs';

assert.equal(resolveRenderGlBackend({ platform: 'linux', override: undefined }), 'angle-egl',
  'linux defaults to angle-egl (headless, no X11)');
assert.equal(resolveRenderGlBackend({ platform: 'darwin', override: undefined }), 'angle');
assert.equal(resolveRenderGlBackend({ platform: 'win32', override: undefined }), 'angle');
for (const backend of RENDER_GL_BACKENDS) {
  assert.equal(resolveRenderGlBackend({ platform: 'linux', override: backend }), backend,
    `CC_RENDER_GL=${backend} is honoured`);
}
// Exact-match semantics are the runtime contract — do not "fix" them here;
// server:check is where a mistyped value becomes visible.
assert.equal(resolveRenderGlBackend({ platform: 'linux', override: ' swangle' }), 'angle-egl',
  'a stray space keeps the platform default');
assert.equal(resolveRenderGlBackend({ platform: 'linux', override: 'SWANGLE' }), 'angle-egl',
  'case is not folded');
assert.equal(resolveRenderGlBackend({ platform: 'linux', override: '' }), 'angle-egl');

assert.deepEqual(
  resolveRenderGlEnv({ platform: 'linux', override: undefined }),
  { envName: 'CC_RENDER_GL', state: 'unset', requested: null, effective: 'angle-egl' },
);
assert.equal(resolveRenderGlEnv({ platform: 'linux', override: '  ' }).state, 'blank',
  'a blank Coolify form value is reported, not silently dropped');
const invalid = resolveRenderGlEnv({ platform: 'linux', override: 'swangel' });
assert.equal(invalid.state, 'invalid', 'a typo is invalid, not a silent default');
assert.equal(invalid.requested, 'swangel');
assert.equal(invalid.effective, 'angle-egl', 'effective stays the runtime fallback');
assert.equal(resolveRenderGlEnv({ platform: 'linux', override: 'swangle' }).state, 'valid');

const previous = process.env.CC_RENDER_GL;
try {
  process.env.CC_RENDER_GL = 'swangle';
  assert.equal(resolveRenderGlBackend({ platform: 'linux' }), 'swangle',
    'CC_RENDER_GL is read on every render, not once at import');
} finally {
  if (previous === undefined) delete process.env.CC_RENDER_GL;
  else process.env.CC_RENDER_GL = previous;
}

console.log('render-gl.verify: GL backend defaults, exact override, and env state reporting hold');
