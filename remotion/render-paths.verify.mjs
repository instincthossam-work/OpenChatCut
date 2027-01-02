// node remotion/render-paths.verify.mjs
import assert from 'node:assert/strict';
import {
  BROWSER_EXECUTABLE_ENV,
  REMOTION_BINARIES_DIR_ENV,
  REMOTION_BUNDLE_ENV,
  REMOTION_HARDWARE_BINARIES_DIR_ENV,
  resolveBinariesDirectory,
  resolveBinariesDirectoryEnv,
  resolveBrowserExecutable,
  resolveBrowserExecutableEnv,
  resolveHardwareBinariesDirectory,
  resolveHardwareBinariesDirectoryEnv,
  resolveRemotionBundle,
  resolveRemotionBundleEnv,
  resolveRenderPathEnv,
} from './render-paths.mjs';

const HOME = '/home/tester';

// Unset: the runtime defaults (Remotion finds its own browser, webpack
// builds the bundle, the compositor package resolves itself).
assert.deepEqual(
  resolveBrowserExecutableEnv({ override: undefined, homeDir: HOME }),
  { envName: 'CC_BROWSER_EXECUTABLE', state: 'unset', requested: null, effective: null, relative: false },
);
assert.equal(resolveBrowserExecutable({ override: undefined, homeDir: HOME }), undefined);
assert.equal(resolveRemotionBundle({ override: undefined, homeDir: HOME }), undefined);
assert.equal(resolveBinariesDirectory({ override: undefined, homeDir: HOME }), null);
assert.equal(
  resolveHardwareBinariesDirectory({ override: undefined, stockOverride: undefined, homeDir: HOME }),
  null,
);

// Blank/whitespace-only counts as unset and is reported, not silently
// dropped — it used to be truthy, so a blank hardware dir even won over
// the stock directory.
for (const blank of ['', '   ', '\t\n']) {
  assert.equal(resolveRenderPathEnv(BROWSER_EXECUTABLE_ENV, blank, HOME).state, 'blank',
    'a blank Coolify form value is reported');
  assert.equal(resolveBrowserExecutable({ override: blank, homeDir: HOME }), undefined);
  assert.equal(resolveRemotionBundle({ override: blank, homeDir: HOME }), undefined);
  assert.equal(resolveBinariesDirectory({ override: blank, homeDir: HOME }), null);
}
assert.equal(
  resolveHardwareBinariesDirectory({ override: '   ', stockOverride: '/opt/stock', homeDir: HOME }),
  '/opt/stock',
  'a blank hardware dir falls back to the stock directory',
);

// A clean absolute path resolves byte-for-byte as the old verbatim read.
assert.equal(resolveBrowserExecutable({ override: '/opt/chrome/headless-shell', homeDir: HOME }),
  '/opt/chrome/headless-shell');
assert.deepEqual(
  resolveBinariesDirectoryEnv({ override: '/opt/compositor', homeDir: HOME }),
  {
    envName: 'CC_REMOTION_BINARIES_DIR', state: 'configured',
    requested: '/opt/compositor', effective: '/opt/compositor', relative: false,
  },
);

// The deliberate bounded change: surrounding spaces are trimmed and ~/
// expands like MEDIA_DIR — both only rescue values that never worked.
assert.equal(resolveBrowserExecutable({ override: '  /opt/chrome/headless-shell  ', homeDir: HOME }),
  '/opt/chrome/headless-shell', 'a stray space no longer breaks the browser path');
assert.equal(resolveRemotionBundle({ override: '~/bundle', homeDir: HOME }), '/home/tester/bundle',
  '~/ expands against the home directory');
assert.equal(resolveRemotionBundle({ override: '~', homeDir: HOME }), HOME);
assert.equal(resolveRemotionBundle({ override: '~other/bundle', homeDir: HOME }), '~other/bundle',
  'only ~/ expands, ~user stays literal (and relative)');

// Relative paths are honoured (as before) but reported as relative, so
// server:check can warn that they resolve against the process cwd.
const relative = resolveHardwareBinariesDirectoryEnv({ override: 'binaries/hw', homeDir: HOME });
assert.equal(relative.state, 'configured');
assert.equal(relative.effective, 'binaries/hw');
assert.equal(relative.relative, true, 'a relative path is flagged, not silently cwd-dependent');
assert.equal(resolveRemotionBundleEnv({ override: '/srv/bundle', homeDir: HOME }).relative, false);

// Hardware mirror: its own directory when configured, else the stock one.
assert.equal(
  resolveHardwareBinariesDirectory({ override: '/opt/hw', stockOverride: '/opt/stock', homeDir: HOME }),
  '/opt/hw',
);
assert.equal(
  resolveHardwareBinariesDirectory({ override: undefined, stockOverride: '/opt/stock', homeDir: HOME }),
  '/opt/stock',
  'without a hardware mirror the hardware attempt uses the ordinary directory',
);
assert.equal(resolveHardwareBinariesDirectoryEnv({ override: undefined, homeDir: HOME }).state, 'unset',
  'the hardware report itself stays unset so the fallback is visible');
assert.equal(REMOTION_BUNDLE_ENV, 'CC_REMOTION_BUNDLE');
assert.equal(REMOTION_BINARIES_DIR_ENV, 'CC_REMOTION_BINARIES_DIR');
assert.equal(REMOTION_HARDWARE_BINARIES_DIR_ENV, 'CC_REMOTION_HARDWARE_BINARIES_DIR');

// Read on every call, never once at import: the packaged runtime sets
// these after modules load (desktop/packaged-runtime.ts).
const previous = {
  browser: process.env.CC_BROWSER_EXECUTABLE,
  bundle: process.env.CC_REMOTION_BUNDLE,
  binaries: process.env.CC_REMOTION_BINARIES_DIR,
  hardware: process.env.CC_REMOTION_HARDWARE_BINARIES_DIR,
};
try {
  process.env.CC_BROWSER_EXECUTABLE = '/opt/browser';
  process.env.CC_REMOTION_BUNDLE = '/opt/bundle';
  process.env.CC_REMOTION_BINARIES_DIR = '/opt/stock';
  process.env.CC_REMOTION_HARDWARE_BINARIES_DIR = '/opt/hw';
  assert.equal(resolveBrowserExecutable(), '/opt/browser');
  assert.equal(resolveRemotionBundle(), '/opt/bundle');
  assert.equal(resolveBinariesDirectory(), '/opt/stock');
  assert.equal(resolveHardwareBinariesDirectory(), '/opt/hw');
  delete process.env.CC_REMOTION_HARDWARE_BINARIES_DIR;
  assert.equal(resolveHardwareBinariesDirectory(), '/opt/stock',
    'unsetting the mirror mid-process falls back on the next call');
} finally {
  const restore = (name, value) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  };
  restore('CC_BROWSER_EXECUTABLE', previous.browser);
  restore('CC_REMOTION_BUNDLE', previous.bundle);
  restore('CC_REMOTION_BINARIES_DIR', previous.binaries);
  restore('CC_REMOTION_HARDWARE_BINARIES_DIR', previous.hardware);
}

console.log('render-paths.verify: unset/blank/configured states, trim + ~/ rescue, relative flag, hardware fallback, and per-call env reads hold');
