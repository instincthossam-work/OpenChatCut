// Windows-run STATIC guards (no Windows execution happens here — real
// build/install/smoke evidence comes from the windows CI workflows and a
// human run; see the windows-run checklist). The local Windows build path
// must not assume a POSIX shell: npm scripts run under cmd.exe on Windows,
// where `VAR=1 command` fails, and execFileSync('npm') cannot spawn
// npm.cmd. These assertions pin the cross-platform forms and referenced
// files so a future edit cannot silently re-break
// `npm run desktop:dist:win` / `desktop:smoke` on a Windows machine.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  scripts: Record<string, string>;
};
const prepare = readFileSync(new URL('./prepare-target.mts', import.meta.url), 'utf8');
const builder = readFileSync(new URL('../config/electron-builder.config.mjs', import.meta.url), 'utf8');

// Scripts a Windows user runs must not use POSIX env-prefix syntax.
for (const name of ['desktop:smoke', 'desktop:dist:win']) {
  const script = pkg.scripts[name];
  assert.ok(script, `missing script ${name}`);
  assert.ok(!/(^|&&\s*)[A-Z_]+=\S+\s+\S/.test(script), `${name} uses POSIX env prefix: ${script}`);
}
// desktop:dist:win must set CC_EB_TARGET through Node, not the shell.
assert.match(pkg.scripts['desktop:dist:win'], /CC_EB_TARGET:'win32-x64'/);
// desktop:smoke must set CC_SMOKE through Node spawn env.
assert.match(pkg.scripts['desktop:smoke'], /CC_SMOKE:'1'/);

// prepare-target must not spawn bare 'npm' unconditionally (npm.cmd on win32).
assert.match(prepare, /npm_execpath/, 'prepare-target should run npm via npm_execpath');
assert.match(prepare, /npm\.cmd/, 'prepare-target should handle npm.cmd on win32');
// Windows target staging: win64 chrome + .exe name + msvc compositor.
assert.match(prepare, /'win32-x64': \{ cft: 'win64'.*chrome-headless-shell\.exe/);

// electron-builder: win nsis target, icon present in repo, win compositor and
// sqlite-vec windows package kept for win32-x64.
assert.match(builder, /win: \{\s*\n\s*target: \['nsis'\]/);
assert.match(builder, /'win32-x64': 'win32-x64-msvc'/);
assert.match(builder, /'win32-x64': 'windows-x64'/);

// Every desktop:* script a Windows user might run: no POSIX env prefixes,
// and every repo file a script names must exist (a renamed file would only
// surface as a failed build on the Windows machine).
for (const [name, script] of Object.entries(pkg.scripts)) {
  // macOS-only dist scripts legitimately use POSIX env prefixes.
  if (!name.startsWith('desktop:') || /:(dist|dist:local|dist:mac)/.test(name)) continue;
  assert.ok(!/(^|&&\s*)[A-Z_]+=\S+\s+\S/.test(script), `${name} uses POSIX env prefix: ${script}`);
  for (const ref of script.matchAll(/(?:^|\s)((?:desktop|config|scripts)\/[A-Za-z0-9_./-]+\.(?:mts|ts|mjs|js|json))/g)) {
    assert.ok(existsSync(new URL(`../${ref[1]}`, import.meta.url)), `${name} references missing file ${ref[1]}`);
  }
}
// Icons electron-builder points at must exist in the repo.
for (const icon of builder.matchAll(/icon: '([^']+)'/g)) {
  assert.ok(existsSync(new URL(`../${icon[1]}`, import.meta.url)), `electron-builder icon missing: ${icon[1]}`);
}

console.log('windows-run.verify: static guards passed (no POSIX shell assumptions, referenced files exist) — not a Windows execution test');
