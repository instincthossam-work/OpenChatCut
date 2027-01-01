#!/usr/bin/env node
// Serve the built dist/ through the same embedded server the desktop app uses
// (server plugins + static files on 127.0.0.1). Run `npm run build` first.
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { startEmbeddedServer } from '../desktop/embedded-server.ts';
import { parseShutdownTimeoutMs } from '../server/graceful-shutdown.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(repoRoot, 'dist');

if (!existsSync(resolve(distDir, 'index.html'))) {
  console.error('[OpenChatCut] dist/index.html not found. Run "npm run build" first.');
  process.exit(1);
}

// The embedded server reads .env.local (and server plugins resolve local state)
// relative to the working directory, so pin it to the repo root like `npm run dev`.
process.chdir(repoRoot);

async function main() {
  const embedded = await startEmbeddedServer(distDir);
  const url = embedded.origin;

  process.stdout.write(`[OpenChatCut] Production server listening on ${url}\n`);
  process.stdout.write(`[OpenChatCut] Mode: production build (${distDir})\n`);

  if (process.argv.includes('--open')) {
    const startCmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    const startArgs = process.platform === 'win32' ? ['/c', 'start', '""', url] : [url];
    spawn(startCmd, startArgs, { detached: true, stdio: 'ignore' }).unref();
  }

  // Graceful shutdown: the first SIGTERM/SIGINT (Coolify redeploy, Ctrl-C)
  // starts a drain — healthz flips to 503, new connections stop, idle ones
  // close, and in-flight requests (exports, uploads) get up to the timeout
  // to finish before the rest are force-closed. A second signal during the
  // drain means "stop waiting" and exits immediately with 130
  // (128 + SIGINT, the conventional interrupted-by-user code).
  let shuttingDown = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (shuttingDown) {
      process.stdout.write(
        `[OpenChatCut] Second ${signal} during shutdown drain — exiting immediately.\n`,
      );
      process.exit(130);
    }
    shuttingDown = true;
    const timeoutMs = parseShutdownTimeoutMs();
    process.stdout.write(
      `[OpenChatCut] ${signal} received — draining in-flight requests `
      + `for up to ${(timeoutMs / 1000).toFixed(timeoutMs % 1000 === 0 ? 0 : 1)}s `
      + '(healthz now 503; send the signal again to force exit)...\n',
    );
    embedded.closeGracefully(timeoutMs)
      .then(({ forced }) => {
        if (forced) {
          process.stdout.write(
            '[OpenChatCut] WARNING: shutdown timeout expired — remaining '
            + 'connections were force-closed and in-flight requests cut.\n',
          );
        } else {
          process.stdout.write('[OpenChatCut] Shutdown complete, all requests drained.\n');
        }
        process.exit(0);
      })
      .catch((err) => {
        console.error('[OpenChatCut] Error during shutdown drain:', err);
        process.exit(1);
      });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[OpenChatCut] Failed to start production server:', err);
  process.exit(1);
});
