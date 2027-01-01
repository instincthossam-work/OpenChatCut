// Gate-coverage invariant: every *.verify.* file on disk must actually run in `npm test`.
//
// The suite is a hand-maintained `&&` chain in package.json with no glob discovery, so a
// new verify file is only ever run because someone remembered to add it by name. Three
// files had silently never run at all (src/media/drag.verify.ts, src/gl/clipFxExport.verify.mjs,
// server/external-agent/external-skill.verify.mjs — the last one only via a separate CI step).
// Tests that never run are worse than no tests: they read as coverage in review.
//
// This check has no allowlist on purpose. An exception here would be invisible in exactly
// the way the original gap was, so a verify that genuinely cannot run in the suite should
// be deleted or fixed, not excused.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts ?? {};

// `npm test` runs pretest, then run-tests.mjs over the `test:serial` segments, then posttest.
const expandNpmRun = (command, depth = 0) => (
  depth > 8 || !command
    ? ''
    : command.replace(/npm run ([a-z0-9:-]+)/g, (whole, name) => (
      scripts[name] ? expandNpmRun(scripts[name], depth + 1) : whole
    ))
);
const gate = expandNpmRun(
  [scripts.pretest, scripts['test:serial'], scripts.posttest].filter(Boolean).join(' && '),
);

// Longest-first alternation: a plain `ts|tsx` order truncates "Foo.verify.tsx" to
// "Foo.verify.ts" and silently reports a covered file as an orphan.
const VERIFY_EXTENSIONS = ['tsx', 'mts', 'cjs', 'mjs', 'ts', 'js'];
const extensionPattern = VERIFY_EXTENSIONS.join('|');
const referenced = new Set(
  [...gate.matchAll(new RegExp(`([A-Za-z0-9_./-]+\\.verify\\.(?:${extensionPattern}))(?![A-Za-z0-9])`, 'g'))]
    .map((match) => match[1].replace(/^\.\//, '')),
);

const isVerifyFile = new RegExp(`\\.verify\\.(?:${extensionPattern})$`);
// package.json names files with "/", so a walked path must be posix-shaped before
// it can be compared with one. On Windows `relative()` returns "a\b\c", which
// matched nothing: every file on disk looked like an orphan and the check failed
// with the entire corpus listed. Split on `sep` rather than replacing "\\" — a
// backslash is a legal character in a POSIX filename.
const posix = (path) => path.split(sep).join('/');
const onDisk = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (isVerifyFile.test(entry.name)) onDisk.push(posix(relative(root, full)));
  }
};
walk(root);

assert.ok(onDisk.length > 400, `expected the full verify corpus, found ${onDisk.length}`);

const orphans = onDisk.filter((file) => !referenced.has(file)).sort();
assert.deepEqual(
  orphans,
  [],
  `${orphans.length} verify file(s) never run in \`npm test\`. Add each to the test:serial chain `
  + `in package.json:\n${orphans.map((file) => `  - ${file}`).join('\n')}`,
);

// Guard the guard: if the path regex ever stops matching, every file would look covered
// and this check would pass while asserting nothing.
assert.ok(
  referenced.has('scripts/verify-gate-coverage.verify.mjs'),
  'this file must appear in the gate chain, or the reference scan is broken',
);

// Linux intentionally skips exact frame mapping. At least one required CI job
// must execute the existing render fixture on a platform that keeps it enabled.
const workflow = yaml.load(readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8'));
assert.ok(Object.hasOwn(workflow.on, 'pull_request'), 'verification must run on pull requests');
const frameSync = workflow.jobs['frame-sync'];
assert.match(frameSync['runs-on'], /^macos-/);
assert.equal(frameSync.if, undefined, 'the render gate cannot be optional on PRs');
assert.equal(frameSync['continue-on-error'], undefined);
assert.ok(frameSync.steps.some((step) => /^actions\/checkout@/.test(step.uses ?? '')));
assert.ok(frameSync.steps.some((step) => step.run === 'npm ci --loglevel=error'));
assert.ok(frameSync.steps.some((step) => step.run === 'brew install ffmpeg'));
const renderStep = frameSync.steps.find((step) => step.run === 'node src/gl/clipFxExport.verify.mjs');
assert.ok(renderStep, 'macOS must run the complete effect and transition render fixture');
assert.equal(renderStep.if, undefined);
assert.equal(renderStep['continue-on-error'], undefined);

// AGENTS.md's 500-line source ceiling applies to new files too. Ask Git for
// tracked + nonignored untracked paths, excluding local generated scratch files.
const dataModules = new Set([
  'src/i18n/dict/ru/index.ts', // Translation dictionary data, no application logic.
  'src/i18n/dict/en/settings.ts', // Translation dictionary data, no application logic.
  'src/i18n/dict/ar/counted.ts', // Arabic counted forms: dictionary data, no application logic.
  'src/i18n/dict/ar/chat.ts', // Translation dictionary data, no application logic.
  'src/i18n/dict/en/chat.ts', // Translation dictionary data, no application logic.
  'src/i18n/dict/ar/settings.ts', // Translation dictionary data, no application logic.
  'src/i18n/dict/ar/studio.ts', // Translation dictionary data, no application logic.
  'src/i18n/dict/en/studio.ts', // Translation dictionary data, no application logic.
  // Extension-pack source data (shader / template code strings) for build-extension-packs.mjs.
  'scripts/extensions/data-effects.mjs',
  'scripts/extensions/data-motion.mjs',
]);
// Files that already sit over the 500-line budget. Each entry names the file, the
// owner who still owes the split, why it is over, when it was recorded and the date
// the exception expires. While the file is over 500 the guard prints it as debt and
// does NOT fail; once the review date has passed and the file is still over, it fails.
// An entry whose file is back under 500, or no longer exists, fails as well, so the
// list cannot hide the next growth. New files over 500 fail immediately, as before.
const GRANDFATHERED = new Map([
  ['server/plugins/motion-video.ts', { owner: 'hossam2111', reason: 'Motion render pipeline (ffmpeg graphs)', recorded: '2026-12-31', reviewBy: '2027-01-14' }],
  ['src/components/StudioPanel.tsx', { owner: 'hossam2111', reason: 'Studio panel shell', recorded: '2026-12-31', reviewBy: '2027-01-14' }],
  ['src/generate/motion-draft.ts', { owner: 'hossam2111', reason: 'Motion draft generator', recorded: '2026-12-31', reviewBy: '2027-01-14' }],
  ['src/export/ExportDialogTabs.tsx', { owner: 'hossam2111', reason: 'Export dialog tabs', recorded: '2026-12-31', reviewBy: '2027-01-14' }],
  ['src/agent/toolError.ts', { owner: 'hossam2111', reason: 'Tool error display mapping', recorded: '2026-12-31', reviewBy: '2027-01-14' }],
  ['src/components/PreviewPanel.tsx', { owner: 'hossam2111', reason: 'Preview panel', recorded: '2026-12-31', reviewBy: '2027-01-14' }],
]);
const BUDGET = 500;

const sourceFiles = [...new Set(execFileSync('git', [
  'ls-files', '--cached', '--others', '--exclude-standard', '-z',
], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean))].filter((file) => (
  /\.(?:tsx|mts|cjs|mjs|ts|js)$/.test(file)
  && !/\.(?:verify|check|test|spec)(?:[.-])|\.d\.ts$/.test(file)
  && !dataModules.has(file)
  && existsSync(join(root, file))
));
/**
 * Who last touched an oversized file. A red gate that names a path but not a
 * person gets fixed by whoever notices it first; naming the author and the date
 * sends it to the person who owns the split.
 */
function provenance(file) {
  try {
    const line = execFileSync('git', ['log', '-1', '--format=%an|%ad', '--date=short', '--', file], { cwd: root, encoding: 'utf8' }).trim();
    const [author, date] = line.split('|');
    return author ? ` — last touched by ${author} ${date}` : '';
  } catch {
    return '';
  }
}
const debts = [];
const expired = [];
const oversizedSources = sourceFiles.flatMap((file) => {
  const source = readFileSync(join(root, file), 'utf8');
  const lines = source.split('\n').length - Number(source.endsWith('\n'));
  const entry = GRANDFATHERED.get(file);
  if (entry) {
    if (lines <= BUDGET) {
      expired.push(`${file}: back under ${BUDGET} (${lines} lines) — drop the entry`);
    } else if (Date.now() > Date.parse(`${entry.reviewBy}T00:00:00Z`)) {
      expired.push(`${file}: ${lines} lines — review date ${entry.reviewBy} has passed, owner ${entry.owner}`);
    } else {
      debts.push(`${file}: ${lines} lines — owner ${entry.owner}, review by ${entry.reviewBy} (${entry.reason}, recorded ${entry.recorded})`);
    }
    return [];
  }
  return lines > BUDGET ? [`${file}: ${lines} lines${provenance(file)}`] : [];
}).sort();
for (const [file, entry] of GRANDFATHERED) {
  if (!existsSync(join(root, file))) expired.push(`${file}: grandfathered entry names a file that no longer exists`);
}
if (debts.length > 0) console.warn(`known size debt, split still owed:\n  ${debts.join('\n  ')}`);
assert.deepEqual(oversizedSources, [],
  `Source files must stay at or below ${BUDGET} lines. Split by responsibility:\n${oversizedSources.join('\n')}`);
assert.deepEqual(expired, [],
  `grandfathered size debt that needs action:\n${expired.join('\n')}`);

console.log(`gate coverage checks passed (${onDisk.length} verify files, all reachable from npm test)`);
