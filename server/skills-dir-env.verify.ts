// OPENCHATCUT_SKILLS_DIR resolution: blank means unset (the keystore trims
// every stored value), configured values pass through trimmed, and the
// default hangs off the given home directory.
// npx tsx server/skills-dir-env.verify.ts
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { resolveSkillsDirEnv, SKILLS_DIR_ENV } from './skills-dir-env.ts';

const home = join('/data', 'home');
const fallback = join(home, '.openchatcut', 'skills');

for (const raw of [undefined, '', '   ']) {
  const resolution = resolveSkillsDirEnv(raw, home);
  assert.equal(resolution.envName, SKILLS_DIR_ENV);
  assert.equal(resolution.state, 'unset', `blank ${JSON.stringify(raw)} is unset`);
  assert.equal(resolution.effective, fallback, 'unset falls back to ~/.openchatcut/skills');
}

const configured = resolveSkillsDirEnv('  /data/skills  ', home);
assert.equal(configured.state, 'configured');
assert.equal(configured.effective, '/data/skills', 'configured value is trimmed like the keystore');

const relative = resolveSkillsDirEnv('relative/skills', home);
assert.equal(relative.state, 'configured');
assert.equal(relative.effective, 'relative/skills',
  'relative values pass through as-is (preflight warns, runtime resolves on cwd)');

console.log('skills-dir-env.verify: all checks passed ✓');
