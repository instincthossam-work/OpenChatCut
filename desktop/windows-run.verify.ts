// Windows-run guards: the local Windows build path must not assume a POSIX
// shell. npm scripts run under cmd.exe on Windows, where `VAR=1 command`
// fails, and execFileSync('npm') cannot spawn npm.cmd. These assertions pin
// the cross-platform forms so a future edit cannot silently re-break
// `npm run desktop:dist:win` / `desktop:smoke` on a Windows machine.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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

console.log('windows-run.verify: Windows build path has no POSIX shell assumptions');
