import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';

/**
 * Stop a child and everything it started. CLIs installed through npm run on
 * Windows behind a `.cmd` shim (cmd.exe → node), and `child.kill()` only ends
 * the direct process: the real CLI survives as a grandchild, keeps the stdout
 * pipe open, and whoever is reading it waits forever. On Windows the whole tree
 * is therefore taken down with `taskkill /T /F`; elsewhere the CLI is the
 * direct child and a plain kill is enough.
 *
 * Same contract as `killProcessTree` in server/antigravity/child-env.ts, kept
 * provider-neutral here so other CLI runners need not depend on that backend.
 */
export function killProcessTree(child: ChildProcess): void {
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform !== 'win32' || !child.pid) {
    child.kill();
    return;
  }
  const taskkill = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
  try {
    const killer = spawn(taskkill, ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    killer.once('error', () => { child.kill(); });
    killer.once('close', (code) => { if (code !== 0) child.kill(); });
  } catch {
    child.kill();
  }
}
