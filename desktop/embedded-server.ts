// Electron embedded production server: a 127.0.0.1 HTTP server provides the same full stack as dev —
// ① seedKeystore(.env.local, cwd semantics are consistent with dev; the packaged version is main first chdir userData)
// ② /llm is mounted by the shared server plugin, /assemblyai injects the key here
// ③ Zero modification and mounting of server plugin (the measured dependency is only middlewares.use + config.logger)
// ④ /media/uploads Direct reading of assets at runtime + dist/ static cover (desktop/static-files.ts)
// The key still only lives in this process; the rendering process (BrowserWindow) only sees the same-origin HTTP API.
import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import type { ViteDevServer } from 'vite';
import { serverPlugins } from '../server/plugins/index.ts';
import { getKey, seedKeystore } from '../server/keystore.ts';
import { trustedEditorRequest } from '../server/editor-auth.ts';
import { proxyMiddleware, type ProxyRoute } from '../server/proxy.ts';
import { parseEnvText } from './env-file.ts';
import { createMiniConnect, type MiniConnect } from './mini-connect.ts';
import { listenWithAffinity } from './embedded-port.ts';
import { runtimeProfile } from '../server/runtime-profile.ts';
import { distStaticMiddleware, uploadsMiddleware } from './static-files.ts';
import { registerProductAssetRoot } from '../server/product-assets.ts';
import { logMediaBinarySelfCheck } from '../server/media-binaries.ts';
import { accessGateEnabled, accessGateMiddleware, healthzMiddleware } from '../server/access-gate.ts';
import { isLoopbackAddress } from '../server/loopback-address.ts';
import {
  closeServerGracefully,
  createShutdownState,
  parseShutdownTimeoutMs,
  type GracefulCloseResult,
  type ShutdownState,
} from '../server/graceful-shutdown.ts';
import { applyHttpTimeouts } from '../server/http-timeouts.ts';
import { applyHttpConnectionLimit } from '../server/http-connection-limit.ts';

export interface EmbeddedServer {
  server: Server;
  port: number;
  origin: string;
  /**
   * Graceful-shutdown state for this server. `shutdownState.shuttingDown`
   * flips true the moment closeGracefully() begins (healthz then answers
   * 503); exposed as the state object so callers can also read it live.
   */
  shutdownState: ShutdownState;
  /**
   * Drain in-flight requests instead of cutting them: stop new
   * connections, close idle ones, wait up to `timeoutMs` (default:
   * OPENCHATCUT_SHUTDOWN_TIMEOUT_MS, else 25s) for active ones, then
   * force-close the remainder. Resolves { forced }.
   */
  closeGracefully(timeoutMs?: number): Promise<GracefulCloseResult>;
}

async function seedFromEnvLocal(): Promise<void> {
  const text = await readFile(resolve(process.cwd(), '.env.local'), 'utf8').catch(() => '');
  seedKeystore(parseEnvText(text));
}

function assemblyHeaders(): Record<string, string> {
  const k = getKey('ASSEMBLYAI_API_KEY');
  return k ? { authorization: k } : {};
}

function assemblyAiProxyAuthorized(req: IncomingMessage): boolean {
  const fetchSite = req.headers['sec-fetch-site'];
  if (fetchSite !== undefined && fetchSite !== 'same-origin' && fetchSite !== 'none') return false;
  const method = req.method?.toUpperCase();
  const isRead = method === 'GET' || method === 'HEAD';
  return trustedEditorRequest(req, !isRead);
}

export function authorizeAssemblyAiProxy(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  if (assemblyAiProxyAuthorized(req)) {
    next();
    return;
  }
  req.resume();
  res.writeHead(403, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify({ error: 'untrusted editor request' }));
}

export function mountAssemblyAiProxy(
  app: Pick<MiniConnect, 'use'>,
  route: ProxyRoute = {
    target: () => 'https://api.assemblyai.com',
    headers: assemblyHeaders,
  },
): void {
  app.use('/assemblyai', authorizeAssemblyAiProxy);
  app.use('/assemblyai', proxyMiddleware(route));
}

export async function startEmbeddedServer(distDir: string): Promise<EmbeddedServer> {
  // Product files (fonts, voice samples, LUTs, …) live in resources/dist when packaged.
  registerProductAssetRoot(distDir);
  // Non-fatal, non-blocking: warn early with an actionable fix if the resolved
  // ffmpeg/ffprobe cannot spawn (copied tree, lost executable bit, missing binary).
  void logMediaBinarySelfCheck();
  await seedFromEnvLocal();

  // Server deployment (Docker/Coolify): OPENCHATCUT_HOST=0.0.0.0 +
  // OPENCHATCUT_PORT=<port>. Refuse a non-loopback bind without the access
  // password — this app holds provider keys and execution tools, so an
  // unauthenticated public bind must be impossible by accident.
  const bindHost = process.env.OPENCHATCUT_HOST?.trim() || '127.0.0.1';
  const bindPortRaw = process.env.OPENCHATCUT_PORT?.trim();
  const bindPort = bindPortRaw ? Number(bindPortRaw) : undefined;
  if (bindPort !== undefined && (!Number.isInteger(bindPort) || bindPort < 1 || bindPort > 65535)) {
    throw new Error(`OPENCHATCUT_PORT must be a valid port (got: ${bindPortRaw})`);
  }
  const loopbackBind = bindHost === 'localhost' || isLoopbackAddress(bindHost);
  if (!loopbackBind && !accessGateEnabled()) {
    throw new Error(
      'Refusing to bind a non-loopback host without OPENCHATCUT_ACCESS_PASSWORD. '
      + 'Set a long random password (and OPENCHATCUT_EDITOR_URL to the public origin), '
      + 'or keep the default loopback bind behind a private network.',
    );
  }

  const app = createMiniConnect((err) => {
    console.error('[embedded-server]', err instanceof Error ? err.message : err);
  });
  const server = createServer((req, res) => app.handle(req, res));
  // Explicit HTTP timeouts instead of Node defaults (60s headers /
  // 300s request / 5s keep-alive): shorter slowloris window, no request
  // ceiling cutting large uploads or agent SSE, keep-alive longer than
  // the proxy's idle timeout. See server/http-timeouts.ts.
  applyHttpTimeouts(server);
  // Cap simultaneous connections (Node default is unbounded): a flood of
  // half-open/slow sockets must hit a ceiling before fd/memory limits.
  // Default 256, OPENCHATCUT_HTTP_MAX_CONNECTIONS overrides. See
  // server/http-connection-limit.ts.
  applyHttpConnectionLimit(server);

  // Health probe first (unauthenticated, no data), then the password gate
  // before anything that can read keys, projects, or execute tools. During
  // a shutdown drain healthz answers 503 so proxies stop routing here.
  const shutdownState = createShutdownState();
  app.use((req, res, next) =>
    healthzMiddleware(req, res, next, () => shutdownState.shuttingDown));
  app.use(accessGateMiddleware);

  // Authorize the renderer request before the proxy can inject the provider key.
  mountAssemblyAiProxy(app);

  // vite server pile: complete set of plugin dependencies = middlewares.use + config.logger (verified by plugin)
  const fake = {
    middlewares: { use: app.use.bind(app) },
    httpServer: server,
    config: {
      logger: {
        info: (msg: string) => console.log(msg),
        warn: (msg: string) => console.warn(msg),
        error: (msg: string) => console.error(msg),
      },
    },
  } as unknown as ViteDevServer;
  for (const plugin of serverPlugins({ projectStoreHttp: true })) {
    const hook = plugin.configureServer;
    const fn = typeof hook === 'function' ? hook : hook?.handler;
    await fn?.call(plugin as never, fake);
  }

  // Static cover at the end: uploading assets at runtime takes precedence over dist's build-stage copy
  app.use('/media/uploads', uploadsMiddleware());
  app.use(distStaticMiddleware(distDir));

  // Port policy: canonical 5199 first (the documented external-MCP address),
  // then the fallback used last time it was busy, then a fresh random port that
  // becomes the remembered one. See listenWithAffinity for why the fallback has
  // to be stable: a random port per launch silently broke registered agents.
  const profile = runtimeProfile();
  const port = await listenWithAffinity(server, {
    ...(profile.mode === 'isolated-dev' ? { profileId: profile.id } : {}),
    host: bindHost,
    ...(bindPort !== undefined ? { exactPort: bindPort } : {}),
  });
  return {
    server,
    port,
    origin: `http://${loopbackBind ? '127.0.0.1' : bindHost}:${port}`,
    shutdownState,
    closeGracefully: (timeoutMs = parseShutdownTimeoutMs()) =>
      closeServerGracefully(server, shutdownState, timeoutMs),
  };
}
