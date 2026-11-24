// Drift gate for the generated-and-committed extension artifacts.
//
// assets/extensions/** and assets/templates/arabic-motion-templates.json are
// generated from scripts/extensions/* but committed (the registry pins each
// pack by sha256), so an edited source with a stale JSON ships silently. This
// rebuilds every artifact in memory and compares it with the committed copy:
// parsed JSON must be deep-equal and the bytes must match (the sha256 depends
// on them). Also checks the root third-party notice points at the license files.
// node scripts/extensions/extension-packs-drift.verify.mjs
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildExtensionOutputs, PACKS_DIR } from './extension-outputs.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FIX = 'run node scripts/extensions/build-extension-packs.mjs';

/** null when the committed copy matches the generated content, else why not. */
function drift(file, committed) {
  if (committed === null) return 'missing';
  if (file.path.endsWith('.json')) {
    try {
      assert.deepStrictEqual(JSON.parse(committed), JSON.parse(file.content));
    } catch (error) {
      return error instanceof SyntaxError ? 'not valid JSON' : 'content differs from the sources';
    }
  }
  return committed === file.content ? null : 'bytes differ (formatting / line endings)';
}

const read = (rel) => (existsSync(join(root, rel)) ? readFileSync(join(root, rel), 'utf8') : null);

// 1. The generator is deterministic, or a drift check would be meaningless.
const built = buildExtensionOutputs();
assert.deepEqual(buildExtensionOutputs().files, built.files, 'buildExtensionOutputs() must be deterministic');
assert.ok(built.files.some((f) => f.path === 'assets/templates/arabic-motion-templates.json'));
assert.ok(built.files.some((f) => f.path === 'assets/extensions/registry.json'));
assert.ok(built.files.filter((f) => f.path.startsWith(`${PACKS_DIR}/`)).length >= 7);

// 2. Every committed artifact equals its rebuilt version.
const stale = built.files.flatMap((file) => {
  const reason = drift(file, read(file.path));
  return reason ? [`${file.path}: ${reason}`] : [];
});
assert.deepEqual(stale, [], `Generated extension files are out of date — ${FIX}:\n${stale.join('\n')}`);

// 3. No orphaned pack JSON that the generator no longer produces.
const generatedPacks = new Set(built.files.map((f) => f.path));
const orphans = readdirSync(join(root, PACKS_DIR))
  .filter((name) => name.endsWith('.json'))
  .map((name) => `${PACKS_DIR}/${name}`)
  .filter((rel) => !generatedPacks.has(rel));
assert.deepEqual(orphans, [], `Pack files not produced by the generator (remove them or ${FIX}):\n${orphans.join('\n')}`);

// 4. Negative controls: the comparison must catch a semantic change and a byte-only change.
const sample = built.files.find((f) => f.path.endsWith('motion-pack.json'));
const changed = JSON.parse(sample.content);
changed.items[0].code += '\n';
assert.equal(drift(sample, JSON.stringify(changed, null, 2) + '\n'), 'content differs from the sources');
assert.equal(drift(sample, sample.content.replace(/\n/g, '\r\n')), 'bytes differ (formatting / line endings)');
assert.equal(drift(sample, null), 'missing');
assert.equal(drift(sample, sample.content), null);

// 5. Licensing notices the generator and the repo root must carry.
const licenses = built.files.find((f) => f.path === 'assets/extensions/LICENSES.md').content;
assert.match(licenses, /Copyright \(c\) 2017-present gl-transitions contributors/, 'gl-transitions MIT block needs its copyright holder');
assert.match(licenses, /### Provenance of the vendored source/);
assert.match(licenses, /Upstream commit \/ release: (?:[0-9a-f]{7,40}|unknown — vendored on \d{4}-\d{2}-\d{2})/);
assert.match(licenses, /sha256 `[0-9a-f]{64}`/);
const notices = read('THIRD_PARTY_NOTICES.md');
assert.ok(notices, 'THIRD_PARTY_NOTICES.md must exist at the repo root');
for (const rel of ['assets/extensions/LICENSES.md', 'assets/fonts/LICENSES.md', 'assets/extensions/LICENSE-Apache-2.0-HyperFrames.txt']) {
  assert.ok(notices.includes(`](${rel})`), `THIRD_PARTY_NOTICES.md must link ${rel}`);
  assert.ok(existsSync(join(root, rel)), `${rel} must exist`);
}
assert.match(notices, /`mg-camcorder-hud`[\s\S]*Apache License,\s+Version 2\.0/, 'the core Apache-2.0 template must be named');

console.log(`extension-packs-drift.verify: ${built.files.length} generated files match their sources`);
