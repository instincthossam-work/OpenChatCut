// Outbound proxy environment resolution, shared by the runtime
// (server/outbound-proxy.ts, server/net.ts) and the server preflight
// (server/server-preflight.ts) so the readiness check reports the exact
// proxy the server would use. Light module on purpose: outbound-proxy.ts
// imports the keystore, and the preflight must stay side-effect free.
//
// The old resolution was `HTTPS_PROXY ?? https_proxy ?? …`, so a blank
// variable (a Coolify form field created and left empty) shadowed a valid
// lower-priority one, and a whitespace/invalid value reached ProxyAgent,
// threw, and was silently swallowed into direct mode — outbound calls then
// failed (or bypassed the intended proxy) with no explanation anywhere.
//
// Rules now: values are trimmed, blank means unset (recorded so the
// preflight can warn by name), the first usable http/https URL wins, and
// unusable values (unparseable, or a scheme undici/HttpsProxyAgent cannot
// speak, e.g. socks5) are recorded and skipped instead of silently
// disabling the proxy. Proxy URLs may carry credentials, so resolutions
// expose a redacted origin for reporting and callers must never print the
// raw value.

export const PROXY_ENV_NAMES = [
  'HTTPS_PROXY',
  'https_proxy',
  'HTTP_PROXY',
  'http_proxy',
] as const;

export type ProxyEnvName = (typeof PROXY_ENV_NAMES)[number];

export interface ProxyEnvResolution {
  readonly state: 'unset' | 'configured' | 'invalid';
  /** Winning variable, when state is 'configured'. */
  readonly envName?: ProxyEnvName;
  /** Proxy URL the runtime actually uses ('' = direct). */
  readonly effective: string;
  /** Redacted origin of `effective` for reporting (no credentials). */
  readonly redacted?: string;
  /** Variables set to blank/whitespace (treated as unset). */
  readonly blankNames: readonly ProxyEnvName[];
  /** Variables whose value is not a usable http/https proxy URL. */
  readonly invalidNames: readonly ProxyEnvName[];
}

/** True when `raw` is a proxy URL undici/HttpsProxyAgent can actually use. */
export function isUsableProxyUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
  } catch {
    return false;
  }
}

/** Origin of a proxy URL with any credentials stripped, for reporting. */
export function redactProxyUrl(raw: string): string {
  try {
    return new URL(raw).origin;
  } catch {
    return '(رابط غير صالح)';
  }
}

export interface ProxyUrlEnvResolution {
  readonly state: 'unset' | 'blank' | 'valid' | 'invalid';
  /** Redacted origin when valid (no credentials). */
  readonly redacted?: string;
}

/**
 * PROXY_URL set in the environment is seeded into the keystore at startup
 * (keystore.ts seedKeystore over KEY_NAMES) and then wins over the standard
 * proxy variables at runtime (outbound-proxy.ts). An unusable value is
 * silently skipped there in favour of the env fallback/direct, so the
 * preflight classifies the env value here — same usability rule, value
 * never echoed (it may carry credentials). A PROXY_URL saved later from
 * the settings UI overrides the seed and is not visible to this check.
 */
export function resolveProxyUrlEnv(
  env: Readonly<Record<string, string | undefined>>,
): ProxyUrlEnvResolution {
  const raw = env.PROXY_URL;
  if (raw === undefined) return { state: 'unset' };
  const value = raw.trim();
  if (!value) return { state: 'blank' };
  if (!isUsableProxyUrl(value)) return { state: 'invalid' };
  return { state: 'valid', redacted: redactProxyUrl(value) };
}

export function resolveProxyEnv(
  env: Readonly<Record<string, string | undefined>>,
): ProxyEnvResolution {
  const blankNames: ProxyEnvName[] = [];
  const invalidNames: ProxyEnvName[] = [];
  for (const name of PROXY_ENV_NAMES) {
    const raw = env[name];
    if (raw === undefined) continue;
    const value = raw.trim();
    if (!value) {
      blankNames.push(name);
      continue;
    }
    if (!isUsableProxyUrl(value)) {
      invalidNames.push(name);
      continue;
    }
    return {
      state: 'configured',
      envName: name,
      effective: value,
      redacted: redactProxyUrl(value),
      blankNames,
      invalidNames,
    };
  }
  return {
    state: invalidNames.length > 0 ? 'invalid' : 'unset',
    effective: '',
    blankNames,
    invalidNames,
  };
}
