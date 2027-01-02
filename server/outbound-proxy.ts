// Unified outbound proxy for every API the server talks to (LLM providers,
// image/video/music/voice generation, model-pack downloads, R2).
//
// Priority: keystore PROXY_URL (user-configured in Settings → Agent models)
// first, then the standard HTTPS_PROXY/HTTP_PROXY environment variables
// (Clash etc.). Node's fetch/undici and node:https do NOT read proxy env
// vars by themselves, so every call site must attach the dispatcher/agent
// from this module explicitly.
//
// Lazily cached: the agent instance is rebuilt only when the resolved URL
// changes, so a settings edit takes effect on the next request.
import { HttpsProxyAgent } from 'https-proxy-agent';
import { ProxyAgent } from 'undici';
import type { Agent as HttpAgent } from 'node:http';
import { getKey } from './keystore.ts';
import { isUsableProxyUrl, resolveProxyEnv } from './proxy-env.ts';

/** Resolved proxy URL from the standard proxy environment variables.
 *  Blank values never shadow a valid one and unusable values are skipped
 *  (proxy-env.ts is the shared source of truth with the preflight). */
export function environmentProxyUrl(): string {
  return resolveProxyEnv(process.env).effective;
}

export function outboundProxyUrl(): string {
  const fromKey = getKey('PROXY_URL').trim();
  // An unusable keystore value must not block the env fallback (it used to
  // win, throw inside ProxyAgent, and silently mean direct mode).
  return fromKey && isUsableProxyUrl(fromKey) ? fromKey : environmentProxyUrl();
}

let cachedDispatcherUrl = '';
let cachedHttpAgentUrl = '';
let cachedDispatcher: ProxyAgent | null = null;
let cachedHttpAgent: HttpAgent | null = null;

/**
 * undici dispatcher for `fetch(url, { dispatcher })`. `undefined` = no proxy
 * (undici falls back to the default global dispatcher).
 */
export function proxyDispatcher(): ProxyAgent | undefined {
  const url = outboundProxyUrl();
  if (url !== cachedDispatcherUrl) {
    cachedDispatcherUrl = url;
    try {
      cachedDispatcher = url ? new ProxyAgent(url) : null;
    } catch {
      cachedDispatcher = null;
    }
  }
  return cachedDispatcher ?? undefined;
}

/**
 * node:http(s) agent (CONNECT tunnel) for http.request/https.request call
 * sites. `undefined` = no proxy.
 */
export function outboundHttpAgent(): HttpAgent | undefined {
  const url = outboundProxyUrl();
  if (url !== cachedHttpAgentUrl) {
    cachedHttpAgentUrl = url;
    try {
      cachedHttpAgent = url ? new HttpsProxyAgent(url) : null;
    } catch {
      cachedHttpAgent = null;
    }
  }
  return cachedHttpAgent ?? undefined;
}

/** curl CLI args for a configured proxy (empty array = direct). */
export function proxyCurlArgs(): string[] {
  const url = outboundProxyUrl();
  return url ? ['-x', url] : [];
}
