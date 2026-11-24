#!/usr/bin/env node
// Serve the built dist/ through the same embedded server the desktop app uses
// (server plugins + static files on 127.0.0.1). Run `npm run build` first.
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { startEmbeddedServer } from '../desktop/embedded-server.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = resolve(repoRoot, 'dist');

if (!existsSync(resolve(distDir, 'index.html'))) {
  console.error('[OpenChatCut] dist/index.html not found. Run "npm run build" first.');
  process.exit(1);
}

// The embedded server reads .env.local (and server plugins resolve local state)
// relative to the working directory, so pin it to the repo root like `npm run dev`.
process.chdir(repoRoot);

const SHUTDOWN_TIMEOUT_MS = 3000;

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

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    process.stdout.write('[OpenChatCut] Shutting down production server...\n');
    // Keep-alive / streaming connections would otherwise hold close() open.
    setTimeout(() => process.exit(0), SHUTDOWN_TIMEOUT_MS).unref();
    embedded.server.close(() => process.exit(0));
    embedded.server.closeAllConnections?.();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[OpenChatCut] Failed to start production server:', err);
  process.exit(1);
});
