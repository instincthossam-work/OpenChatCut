// Server readiness preflight: validate deployment configuration WITHOUT
// starting the server, so a Coolify/Docker misconfiguration (missing access
// password, wrong editor origin, unwritable data volume, broken ffmpeg…)
// is one command away instead of a log-reading session after a failed boot.
//
//   npm run server:check [-- --json]
//
// The collector only reads env + filesystem metadata and spawns the media
// binaries with -version/-filters. It never writes anything and never puts
// secret values (access password, MCP token) into messages — presence and
// length category only.
import { spawn } from 'node:child_process';
import { access, stat, statfs } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import {
  accessGateEnabled,
  ACCESS_PASSWORD_ENV,
  ACCESS_USER_ENV,
  AUTH_LOCKOUT_MS_ENV,
  AUTH_MAX_FAILURES_ENV,
  AUTH_WINDOW_MS_ENV,
  DEFAULT_ACCESS_USER,
  parseAuthThrottleConfig,
  resolveAccessUserEnv,
  resolveTrustProxyEnv,
  TRUST_PROXY_ENV,
} from './access-gate.ts';
import {
  DEFAULT_SHUTDOWN_TIMEOUT_MS,
  MAX_SHUTDOWN_TIMEOUT_MS,
  SHUTDOWN_TIMEOUT_ENV,
} from './graceful-shutdown.ts';
import {
  DEFAULT_HTTP_MAX_CONNECTIONS,
  DEFAULT_MOBILE_HTTP_MAX_CONNECTIONS,
  HTTP_MAX_CONNECTIONS_ENV,
  MAX_HTTP_MAX_CONNECTIONS,
  MIN_HTTP_MAX_CONNECTIONS,
  resolveHttpMaxConnectionsEnv,
} from './http-connection-limit.ts';
import {
  MIN_HTTP_TIMEOUT_MS,
  resolveHttpTimeoutsEnv,
  type HttpTimeoutEnvResolution,
} from './http-timeouts.ts';
import {
  DERIVATIVE_CONCURRENCY_ENV,
  MAX_DERIVATIVE_CONCURRENCY,
  MIN_DERIVATIVE_CONCURRENCY,
  resolveDerivativeConcurrencyEnv,
} from './derivative-queue.ts';
import {
  MAX_ACTIVE_EXPORTS_ENV,
  MAX_MAX_ACTIVE_EXPORTS,
  resolveMaxActiveExportsEnv,
} from './export-limits.ts';
import { isLoopbackAddress } from './loopback-address.ts';
import {
  DEFAULT_UPLOAD_MAX_BYTES,
  resolveUploadMaxBytesEnv,
  UPLOAD_MAX_BYTES_ENV,
} from './upload-limits.ts';
// @ts-expect-error — plain .mjs render pipeline has no .d.ts (same as export-rendering.ts)
import { resolveRenderConcurrencyEnv } from '../remotion/performance.mjs';
// @ts-expect-error — plain .mjs, dependency-free on purpose (see render-gl.mjs)
import { RENDER_GL_BACKENDS, resolveRenderGlEnv } from '../remotion/render-gl.mjs';
// @ts-expect-error — plain .mjs, dependency-free on purpose (see video-decoder.mjs)
import { resolveServerVideoDecoderEnv } from '../remotion/video-decoder.mjs';
// @ts-expect-error — plain .mjs, shared with browser code (see render-timeout.mjs)
import {
  MAX_RENDER_TIMEOUT_MS,
  MIN_RENDER_TIMEOUT_MS,
  resolveRenderTimeoutEnv,
} from '../remotion/render-timeout.mjs';
// @ts-expect-error — plain .mjs, dependency-free on purpose (see compositor-frame-retry.mjs)
import {
  MIN_RECOMMENDED_OFFTHREAD_CACHE_BYTES,
  resolveOffthreadCacheEnv,
} from '../remotion/compositor-frame-retry.mjs';
// @ts-expect-error — plain .mjs, dependency-free on purpose (see render-paths.mjs)
import {
  resolveBinariesDirectoryEnv,
  resolveBrowserExecutableEnv,
  resolveHardwareBinariesDirectoryEnv,
  resolveRemotionBundleEnv,
} from '../remotion/render-paths.mjs';
import { FFMPEG_THREADS_ENV, resolveFfmpegThreadsEnv } from './media-process.ts';
import { resolveHardwareEncodingEnv } from './media-acceleration.ts';
import { resolveAgentCliPathsEnv } from './agent-cli-path-env.ts';
import { FONT_FILE_ENV, resolveFontFileEnv } from './frame-grid.ts';
import { resolveSkillsDirEnv, SKILLS_DIR_ENV } from './skills-dir-env.ts';
import { MEDIA_DIR_ENV, resolveMediaDirEnv } from './media-dir-env.ts';
import { PROXY_ENV_NAMES, resolveProxyEnv, resolveProxyUrlEnv } from './proxy-env.ts';
import {
  MULTIPART_MAX_BYTES_ENV,
  resolveMultipartLimitsEnv,
} from './multipart-limits.ts';
import {
  MIN_RECOMMENDED_PREVIEW_CACHE_BYTES,
  PREVIEW_CACHE_MAX_BYTES_ENV,
  resolvePreviewCacheMaxBytesEnv,
} from './preview-cache-limit.ts';
import {
  checkMediaBinary, resolveMediaBinaryEnv, resolveWhisperCliEnv,
  type MediaBinaryCheck,
} from './media-binaries.ts';
import { resolveCapcutCliEnv } from './external-agent/capcut-command.ts';
import {
  TOGGLE_SETTINGS,
  parseToggleSetting,
  toggleSettingEnabled,
} from './toggle-setting.ts';
import { PROVIDER_SETTINGS, parseProviderSetting } from './provider-setting.ts';
import {
  PROVIDER_BASE_URL_NAMES,
  PROVIDER_BASE_URL_REASON_LABELS,
  parseProviderBaseUrl,
} from './provider-base-url.ts';
import {
  AGENT_IMPORT_ROOTS_ENV,
  agentImportRootShape,
  resolveAgentImportRootsEnv,
} from './agent-import-roots-env.ts';
import type {
  PersistencePathEnvResolution,
  RuntimeProfile,
} from './runtime-profile.ts';

export type PreflightStatus = 'ok' | 'warn' | 'error' | 'info';

export interface PreflightCheck {
  readonly id: string;
  readonly status: PreflightStatus;
  readonly message: string;
}

export interface ServerPreflightResult {
  readonly checks: PreflightCheck[];
  readonly summary: Readonly<Record<PreflightStatus, number> & { total: number }>;
}

type PreflightEnv = Readonly<Record<string, string | undefined>>;

export interface ServerPreflightOptions {
  readonly env?: PreflightEnv;
  readonly cwd?: string;
  readonly homeDir?: string;
  /** Directory holding the built editor (default: <cwd>/dist). */
  readonly distDir?: string;
  /** Injectable for tests; defaults to checkMediaBinary. */
  readonly checkBinary?: (name: 'ffmpeg' | 'ffprobe', bin: string) => Promise<MediaBinaryCheck>;
  /** Injectable for tests; defaults to spawning `ffmpeg -filters`. */
  readonly checkLibass?: (bin: string) => Promise<boolean>;
  /** Injectable for tests; defaults to fs.statfs. */
  readonly statfsFn?: (path: string) => Promise<{ bavail: number; bsize: number }>;
  /** Injectable for tests; defaults to the real system font candidates. */
  readonly fontSystemCandidates?: readonly string[];
  /** Injectable for tests; defaults to process.platform. HOME only drives
   *  os.homedir() on POSIX — Windows uses USERPROFILE instead. */
  readonly platform?: string;
  /** Injectable for tests; defaults to the real bundled whisper-cli
   *  candidates (public/whisper-cli/<platform>/ + packaged resources). */
  readonly whisperCliCandidates?: readonly string[];
}

const MIN_PASSWORD_LENGTH = 16;
const DISK_ERROR_BYTES = 500 * 1024 * 1024;
const DISK_WARN_BYTES = 2 * 1024 * 1024 * 1024;

function check(id: string, status: PreflightStatus, message: string): PreflightCheck {
  return { id, status, message };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = units[0];
  for (let i = 1; i < units.length && value >= 1024; i += 1) {
    value /= 1024;
    unit = units[i];
  }
  return `${value.toFixed(1)} ${unit}`;
}

function truncate(text: string, max = 120): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
}

/** Nearest existing ancestor of `path` (itself included), or null at the root. */
async function nearestExisting(path: string): Promise<{ path: string; isDirectory: boolean } | null> {
  let current = resolve(path);
  for (;;) {
    try {
      const info = await stat(current);
      return { path: current, isDirectory: info.isDirectory() };
    } catch {
      const parent = dirname(current);
      if (parent === current) return null;
      current = parent;
    }
  }
}

async function isWritable(path: string): Promise<boolean> {
  try {
    await access(path, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

async function isReadable(path: string): Promise<boolean> {
  try {
    await access(path, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

/** Problems with one configured persistence-path override, or [] when it is
 *  usable. Never an error: the server still starts — the risk is silent
 *  data loss (a path outside the persistent volume dies with the container)
 *  or a legacy file that is never found. Paths are not secrets, so a
 *  mistyped one is echoed truncated. */
async function persistencePathProblems(
  resolution: PersistencePathEnvResolution,
  options: {
    rootDir: string;
    cwd: string;
    serverMode: boolean;
    kind: 'file' | 'dir';
    outsideConsequence: string;
  },
): Promise<string[]> {
  const { envName, effective } = resolution;
  if (resolution.state === 'ignored') {
    return [`${envName} متظبط بس هيتجاهل — بروفايل التطوير المعزول (isolated dev) ما بيقبلش تجاوزات مسارات التخزين، والفعّال هو الافتراضي جوه مجلد البيانات: ${effective}`];
  }
  if (resolution.state === 'unset') return [];
  const problems: string[] = [];
  if (!effective.trim()) {
    problems.push(`${envName} متظبط بقيمة فاضية — وقت التشغيل بياخدها حرفيًا كمسار فاضي فالملف القديم مش هيتلاقى أبدًا؛ شيل المتغير عشان يرجع الافتراضي جوه مجلد البيانات`);
    return problems;
  }
  if (effective !== effective.trim()) {
    problems.push(`${envName}=${truncate(effective, 80)} محاط بمسافات ووقت التشغيل بياخده حرفيًا بالمسافات — غالبًا غلطة كتابة والملف الحقيقي مش هيتلاقى`);
  }
  const absolute = resolve(options.cwd, effective);
  if (!isAbsolute(effective)) {
    problems.push(`${envName}=${truncate(effective, 80)} مسار نسبي — هيتحل على مجلد تشغيل العملية ويدّي ${truncate(absolute, 80)}، وده بيتغير حسب مكان الإطلاق وفي الحاوية غالبًا بره الحجم الدائم؛ استخدم مسار مطلق جوه مجلد البيانات`);
  }
  const nearest = await nearestExisting(absolute);
  if (nearest && nearest.path === absolute) {
    if (options.kind === 'file' && nearest.isDirectory) {
      problems.push(`${envName} بيشاور على مجلد مش ملف (${truncate(absolute, 80)}) — ملف JSON القديم مش هيتقرأ منه`);
    } else if (options.kind === 'dir' && !nearest.isDirectory) {
      problems.push(`${envName} بيشاور على ملف عادي مش مجلد (${truncate(absolute, 80)}) — أي كتابة جواه هتفشل`);
    } else if (options.kind === 'file' && !(await isReadable(absolute))) {
      problems.push(`${envName} بيشاور على ملف مش قابل للقراءة (${truncate(absolute, 80)}) — راجع الصلاحيات`);
    } else if (options.kind === 'dir' && !(await isWritable(absolute))) {
      problems.push(`${envName} بيشاور على مجلد مش قابل للكتابة (${truncate(absolute, 80)}) — راجع صلاحيات الحجم الدائم (volume)`);
    }
  } else if (nearest && !nearest.isDirectory) {
    problems.push(`${envName} مساره ${truncate(absolute, 80)} مش هيتخلق: ${truncate(nearest.path, 80)} ملف عادي واقف في الطريق`);
  }
  if (options.serverMode
    && absolute !== resolve(options.rootDir)
    && !isInsideDir(options.rootDir, absolute)) {
    problems.push(`${envName} بره مجلد البيانات (${truncate(absolute, 80)}) — في وضع النشر ده بره الحجم الدائم وهيضيع مع إعادة بناء أو نشر الحاوية: ${options.outsideConsequence}؛ حطه جوه مجلد البيانات (${options.rootDir}) أو شيل المتغير`);
  }
  return problems;
}

function isInsideDir(dir: string, path: string): boolean {
  const rel = relative(resolve(dir), resolve(path));
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** True when ffmpeg lists the libass-backed ass/subtitles filters. Never rejects. */
function ffmpegHasLibass(bin: string, timeoutMs = 5_000): Promise<boolean> {
  return new Promise((resolveCheck) => {
    let settled = false;
    const done = (value: boolean) => { if (!settled) { settled = true; resolveCheck(value); } };
    let child;
    try {
      child = spawn(bin, ['-hide_banner', '-filters'], { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch {
      done(false);
      return;
    }
    let out = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); done(false); }, timeoutMs);
    child.stdout?.on('data', (chunk) => { out += chunk; });
    child.stderr?.on('data', (chunk) => { out += chunk; });
    child.on('error', () => { clearTimeout(timer); done(false); });
    child.on('close', () => {
      clearTimeout(timer);
      done(/^\s*\S+\s+(ass|subtitles)\s/m.test(out));
    });
  });
}

export async function collectServerPreflight(
  options: ServerPreflightOptions = {},
): Promise<ServerPreflightResult> {
  const env: PreflightEnv = options.env ?? process.env;
  const cwd = options.cwd ?? process.cwd();
  const checks: PreflightCheck[] = [];

  // --- bind host / port (mirrors desktop/embedded-server.ts) ---------------
  const bindHost = env.OPENCHATCUT_HOST?.trim() || '127.0.0.1';
  const hostValid = /^[A-Za-z0-9._:%-]+$/.test(bindHost) || /^\[[0-9a-fA-F:]+\]$/.test(bindHost);
  const loopbackBind = bindHost === 'localhost' || isLoopbackAddress(bindHost);
  checks.push(hostValid
    ? check('bind-host', 'ok', `عنوان الربط OPENCHATCUT_HOST=${bindHost}${loopbackBind ? ' (محلي فقط)' : ' (غير محلي — هيتعرّض بره الجهاز)'}`)
    : check('bind-host', 'error', `OPENCHATCUT_HOST شكله غلط: ${truncate(bindHost, 60)} — استخدم IP أو اسم مضيف زي 0.0.0.0 أو 127.0.0.1`));

  const portRaw = env.OPENCHATCUT_PORT?.trim();
  if (!portRaw) {
    checks.push(check('bind-port', 'info', 'OPENCHATCUT_PORT مش متظبط — السيرفر هيستخدم البورت الافتراضي 5199'));
  } else if (!/^\d+$/.test(portRaw) || Number(portRaw) < 1 || Number(portRaw) > 65535) {
    checks.push(check('bind-port', 'error', `OPENCHATCUT_PORT لازم يكون رقم بين 1 و65535 (القيمة الحالية: ${truncate(portRaw, 40)})`));
  } else {
    checks.push(check('bind-port', 'ok', `بورت الربط OPENCHATCUT_PORT=${portRaw}`));
  }

  // --- access password ------------------------------------------------------
  const passwordSet = accessGateEnabled(env as NodeJS.ProcessEnv);
  const passwordLength = env.OPENCHATCUT_ACCESS_PASSWORD?.trim().length ?? 0;
  const serverMode = !loopbackBind || passwordSet;
  if (!loopbackBind && !passwordSet) {
    checks.push(check('access-password', 'error',
      'ربط غير محلي من غير OPENCHATCUT_ACCESS_PASSWORD — السيرفر هيرفض يشتغل أصلًا. ظبط كلمة سر طويلة عشوائية'));
  } else if (passwordSet && passwordLength < MIN_PASSWORD_LENGTH) {
    checks.push(check('access-password', 'warn',
      `OPENCHATCUT_ACCESS_PASSWORD قصيرة (أقل من ${MIN_PASSWORD_LENGTH} حرف) — استخدم كلمة سر طويلة عشوائية`));
  } else if (passwordSet) {
    checks.push(check('access-password', 'ok',
      `OPENCHATCUT_ACCESS_PASSWORD متظبطة وطولها كافٍ (${MIN_PASSWORD_LENGTH}+ حرف)`));
  } else {
    checks.push(check('access-password', 'info',
      'OPENCHATCUT_ACCESS_PASSWORD مش متظبطة — تمام للتشغيل المحلي على 127.0.0.1 بس'));
  }

  // --- access user ------------------------------------------------------------
  // A user name with ':' can never log in (Basic credentials split at the
  // first colon) and control characters cannot be typed reliably — that
  // is a silent total lockout, so it errors here instead of at the first
  // login attempt. The configured name itself is never printed.
  const accessUser = resolveAccessUserEnv(env as NodeJS.ProcessEnv);
  if (accessUser.state === 'invalid') {
    checks.push(check('access-user', 'error',
      accessUser.invalidReason === 'colon'
        ? `${ACCESS_USER_ENV} فيه علامة : — تسجيل الدخول مستحيل نهائيًا لأن Basic Auth بيقسم الاسم وكلمة السر عند أول :. اختار اسم مستخدم من غير : أو شيل المتغير عشان يرجع الافتراضي ${DEFAULT_ACCESS_USER}`
        : `${ACCESS_USER_ENV} فيه حروف تحكم (control characters) — تسجيل الدخول بيه مستحيل عمليًا. اختار اسم مستخدم عادي من غير حروف تحكم أو شيل المتغير عشان يرجع الافتراضي ${DEFAULT_ACCESS_USER}`));
  } else if (accessUser.state === 'valid' && passwordSet) {
    checks.push(check('access-user', 'ok',
      `${ACCESS_USER_ENV} متظبط وصالح — تسجيل الدخول هيطلب الاسم ده مع كلمة السر`));
  } else if (accessUser.state === 'valid') {
    checks.push(check('access-user', 'warn',
      `${ACCESS_USER_ENV} متظبط بس مفيش ${ACCESS_PASSWORD_ENV} — الاسم هيتم تجاهله لحد ما تتظبط كلمة سر وصول`));
  } else {
    checks.push(check('access-user', 'info',
      `${ACCESS_USER_ENV} مش متظبط — اسم مستخدم تسجيل الدخول الافتراضي ${DEFAULT_ACCESS_USER}`));
  }

  // --- editor origin ---------------------------------------------------------
  const editorUrlRaw = env.OPENCHATCUT_EDITOR_URL?.trim();
  if (!editorUrlRaw) {
    checks.push(serverMode
      ? check('editor-url', 'warn',
        'OPENCHATCUT_EDITOR_URL مش متظبطة والسيرفر في وضع نشر — طلبات الكتابة ورا الدومين هتترفض 403 (فحص Origin). ظبطها على الأصل العام بالظبط، مثال https://cut.yourdomain.com')
      : check('editor-url', 'info', 'OPENCHATCUT_EDITOR_URL مش متظبطة — مش لازمة للتشغيل المحلي'));
  } else {
    let url: URL | null = null;
    try { url = new URL(editorUrlRaw); } catch { url = null; }
    if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
      // Never echo the raw value: it could carry credentials.
      checks.push(check('editor-url', 'error',
        'OPENCHATCUT_EDITOR_URL مش رابط http/https صالح — لازم تكون الأصل العام بس، مثال https://cut.yourdomain.com'));
    } else if (url.username || url.password || (url.pathname !== '/' && url.pathname !== '')
      || url.search || url.hash) {
      checks.push(check('editor-url', 'error',
        `OPENCHATCUT_EDITOR_URL لازم تكون أصل بس من غير مسار أو بيانات دخول أو ? أو # (الأصل الحالي: ${url.origin})`));
    } else if (url.protocol === 'http:'
      && url.hostname !== 'localhost' && !isLoopbackAddress(url.hostname)) {
      checks.push(check('editor-url', 'warn',
        `OPENCHATCUT_EDITOR_URL على http بره الجهاز (${url.origin}) — كلمة السر هتمشي مكشوفة؛ فعّل HTTPS من Coolify`));
    } else {
      checks.push(check('editor-url', 'ok', `OPENCHATCUT_EDITOR_URL=${url.origin}`));
    }
  }

  // --- runtime profile / data dir -------------------------------------------
  // Imported dynamically: runtime-profile resolves the ACTIVE profile at
  // module load, so a bad OPENCHATCUT_DATA_DIR in this process's own env
  // would throw on a static import before we could report it as a check.
  let profile: RuntimeProfile | null = null;
  let profileError: string | null = null;
  let resolvePersistencePaths: typeof import('./runtime-profile.ts').resolvePersistencePathsEnv | null = null;
  try {
    const runtimeProfileModule = await import('./runtime-profile.ts');
    resolvePersistencePaths = runtimeProfileModule.resolvePersistencePathsEnv;
    profile = runtimeProfileModule.resolveRuntimeProfile(env, { cwd, homeDir: options.homeDir });
  } catch (error) {
    profileError = error instanceof Error ? error.message : String(error);
  }

  let diskTarget: string | null = null;
  if (!profile) {
    checks.push(check('data-dir', 'error',
      `إعداد مجلد البيانات غلط والسيرفر مش هيقوم: ${truncate(profileError ?? 'unknown error', 160)}`));
  } else {
    const rootDir = profile.rootDir;
    const nearest = await nearestExisting(rootDir);
    if (nearest && nearest.path === resolve(rootDir) && nearest.isDirectory) {
      diskTarget = nearest.path;
      checks.push(await isWritable(rootDir)
        ? check('data-dir', 'ok', `مجلد البيانات موجود وقابل للكتابة: ${rootDir}`)
        : check('data-dir', 'error', `مجلد البيانات موجود بس مش قابل للكتابة: ${rootDir} — راجع صلاحيات الحجم الدائم (volume)`));
    } else if (nearest && !nearest.isDirectory) {
      diskTarget = dirname(nearest.path);
      checks.push(check('data-dir', 'error',
        `مجلد البيانات ${rootDir} مش هيتخلق: ${nearest.path} ملف عادي واقف في الطريق — راجع OPENCHATCUT_DATA_DIR وتركيب الحجم`));
    } else if (nearest && await isWritable(nearest.path)) {
      diskTarget = nearest.path;
      checks.push(check('data-dir', 'warn',
        `مجلد البيانات لسه مش موجود وهيتخلق عند أول تشغيل: ${rootDir}`));
    } else {
      diskTarget = nearest?.path ?? null;
      checks.push(check('data-dir', 'error',
        `مجلد البيانات ${rootDir} مش موجود وأقرب مجلد فوقه مش قابل للكتابة — راجع صلاحيات الحجم الدائم (volume)`));
    }
  }

  // --- disk space -------------------------------------------------------------
  let diskFreeBytes: number | null = null;
  if (!diskTarget) {
    checks.push(check('disk-space', 'info', 'مساحة القرص: اتخطّت عشان مجلد البيانات نفسه مش سليم'));
  } else {
    try {
      const stats = await (options.statfsFn ?? statfs)(diskTarget);
      const free = Number(stats.bavail) * Number(stats.bsize);
      if (!Number.isFinite(free) || free < 0) throw new Error('invalid statfs result');
      diskFreeBytes = free;
      if (free < DISK_ERROR_BYTES) {
        checks.push(check('disk-space', 'error',
          `المساحة الفاضية على قرص البيانات ${formatBytes(free)} بس — أقل من 500 MB، المشاريع والتصدير هيقفوا. فضّي مساحة أو كبّر القرص`));
      } else if (free < DISK_WARN_BYTES) {
        checks.push(check('disk-space', 'warn',
          `المساحة الفاضية على قرص البيانات ${formatBytes(free)} — أقل من 2 GB، الميديا والتصديرات بتكبر بسرعة`));
      } else {
        checks.push(check('disk-space', 'ok', `المساحة الفاضية على قرص البيانات: ${formatBytes(free)}`));
      }
    } catch {
      checks.push(check('disk-space', 'warn', 'مساحة القرص الفاضية مش معروفة (فحص القرص فشل) — اتأكد يدويًا إن فيه مساحة كفاية'));
    }
  }

  // --- keystore location -------------------------------------------------------
  if (!profile) {
    checks.push(check('keystore', 'info', 'مكان ملف الإعدادات (keystore): اتخطّى عشان مجلد البيانات مش سليم'));
  } else if (isInsideDir(profile.rootDir, profile.keystorePath)) {
    checks.push(check('keystore', 'ok',
      `ملف الإعدادات جوه مجلد البيانات وهيعيش مع إعادة النشر: ${profile.keystorePath}`));
  } else if (serverMode) {
    checks.push(check('keystore', 'warn',
      `ملف الإعدادات بره مجلد البيانات (${profile.keystorePath}) — الإعدادات ومفاتيح المزودين هيضيعوا مع إعادة النشر. ظبط OPENCHATCUT_KEYSTORE_PATH على مسار جوه الحجم الدائم`));
  } else {
    checks.push(check('keystore', 'info', `ملف الإعدادات المحلي: ${profile.keystorePath}`));
  }

  // --- persistence-path overrides ------------------------------------------------
  // OPENCHATCUT_GENERATION_JOB_STORE (legacy generation-jobs JSON, imported
  // into the SQLite store under the data dir; current jobs already live
  // there) and OPENCHATCUT_PROJECT_STORE_AUTH_DIR (project-store auth dir)
  // default inside the data dir, but a configured value is taken as-is:
  // relative, blank, or outside the persistent volume it silently points
  // at ephemeral container storage and dies on redeploy. The resolver is
  // the runtime's own, so the effective paths reported here are the ones
  // the server would use. Warn, never error — the server still starts.
  if (!profile || !resolvePersistencePaths) {
    checks.push(check('generation-job-store', 'info',
      'مسار ملف مهام التوليد القديم: اتخطّى عشان مجلد البيانات مش سليم'));
    checks.push(check('project-store-auth-dir', 'info',
      'مجلد مصادقة مخزن المشاريع: اتخطّى عشان مجلد البيانات مش سليم'));
  } else {
    const persistence = resolvePersistencePaths(
      env, profile.rootDir, profile.mode === 'isolated-dev',
    );
    const generationProblems = await persistencePathProblems(
      persistence.generationJobStore,
      {
        rootDir: profile.rootDir,
        cwd,
        serverMode,
        kind: 'file',
        outsideConsequence: 'الملف القديم مش هيتلاقى للاستيراد في SQLite (المهام الحالية نفسها في SQLite جوه مجلد البيانات)',
      },
    );
    if (generationProblems.length > 0) {
      checks.push(check('generation-job-store', 'warn', generationProblems.join('؛ ')));
    } else if (persistence.generationJobStore.state === 'configured') {
      checks.push(check('generation-job-store', 'ok',
        `ملف مهام التوليد القديم متظبط بـ${persistence.generationJobStore.envName} وصالح: ${resolve(cwd, persistence.generationJobStore.effective)} (بيستورد منه لـSQLite؛ المهام الحالية في SQLite جوه مجلد البيانات)`));
    } else {
      checks.push(check('generation-job-store', 'info',
        `${persistence.generationJobStore.envName} مش متظبط — ملف مهام التوليد القديم الافتراضي جوه مجلد البيانات: ${persistence.generationJobStore.effective} (المهام الحالية في SQLite هناك)`));
    }
    const authProblems = await persistencePathProblems(
      persistence.authDir,
      {
        rootDir: profile.rootDir,
        cwd,
        serverMode,
        kind: 'dir',
        outsideConsequence: 'أي بيانات مصادقة فيه هتضيع',
      },
    );
    if (authProblems.length > 0) {
      checks.push(check('project-store-auth-dir', 'warn', authProblems.join('؛ ')));
    } else if (persistence.authDir.state === 'configured') {
      checks.push(check('project-store-auth-dir', 'ok',
        `مجلد مصادقة مخزن المشاريع متظبط بـ${persistence.authDir.envName} وصالح: ${resolve(cwd, persistence.authDir.effective)}`));
    } else {
      checks.push(check('project-store-auth-dir', 'info',
        `${persistence.authDir.envName} مش متظبط — مجلد مصادقة مخزن المشاريع الافتراضي جوه مجلد البيانات: ${persistence.authDir.effective}`));
    }
  }


  // --- home directory ---------------------------------------------------------
  // Several stores hang off os.homedir(), not the data dir: mirrored custom
  // skills (~/.openchatcut/skills), installed extension packs
  // (~/.openchatcut/plugins), the generated MCP token, and the Codex/Copilot
  // agent homes. The Docker image pins HOME=/data/home so they persist, but
  // a blank/relative HOME in Coolify (or an override outside the volume)
  // silently relocates them under the process cwd / ephemeral storage and
  // they die on redeploy — Node returns '' for a blank HOME on POSIX, so
  // joins become relative paths. Warn, never error: the server still starts.
  const homePlatform = options.platform ?? process.platform;
  const homeFromEnv = homePlatform !== 'win32' && 'HOME' in env;
  const rawHome = homeFromEnv ? (env.HOME ?? '') : (options.homeDir ?? homedir());
  {
    const homeProblems: string[] = [];
    if (!rawHome.trim()) {
      homeProblems.push(homeFromEnv
        ? 'HOME متظبط فاضي — os.homedir() هيرجع قيمة فاضية فالمهارات المخصصة والإضافات وتوكن MCP المولّد وبيوت وكلاء Codex/Copilot هيقعوا في مسارات نسبية تحت مجلد تشغيل العملية ويضيعوا مع إعادة النشر؛ شيل المتغير أو ظبطه على مجلد جوه الحجم الدائم (الصورة الرسمية بتستخدم /data/home)'
        : 'مجلد البيت (home) فاضي — المهارات المخصصة والإضافات وتوكن MCP المولّد هيقعوا في مسارات نسبية تحت مجلد تشغيل العملية؛ ظبط HOME على مجلد جوه الحجم الدائم (الصورة الرسمية بتستخدم /data/home)');
    } else {
      if (rawHome !== rawHome.trim()) {
        homeProblems.push(`HOME=${truncate(rawHome, 80)} محاط بمسافات وos.homedir() بياخده حرفيًا بالمسافات — غالبًا غلطة كتابة والمجلد الحقيقي مش هيتلاقى`);
      }
      const absoluteHome = resolve(cwd, rawHome);
      if (!isAbsolute(rawHome)) {
        homeProblems.push(`HOME=${truncate(rawHome, 80)} مسار نسبي — هيتحل على مجلد تشغيل العملية ويدّي ${truncate(absoluteHome, 80)}، وده بيتغير حسب مكان الإطلاق وفي الحاوية غالبًا بره الحجم الدائم؛ استخدم مسار مطلق جوه مجلد البيانات`);
      }
      const nearestHome = await nearestExisting(absoluteHome);
      if (nearestHome && nearestHome.path === absoluteHome && !nearestHome.isDirectory) {
        homeProblems.push(`HOME بيشاور على ملف عادي مش مجلد (${truncate(absoluteHome, 80)}) — كتابة المهارات والإضافات وتوكن MCP جواه هتفشل`);
      } else if (nearestHome && nearestHome.path === absoluteHome
        && !(await isWritable(absoluteHome))) {
        homeProblems.push(`مجلد البيت مش قابل للكتابة (${truncate(absoluteHome, 80)}) — حفظ المهارات المخصصة والإضافات وتوكن MCP هيفشل؛ راجع صلاحيات الحجم الدائم (volume)`);
      } else if (nearestHome && !nearestHome.isDirectory) {
        homeProblems.push(`مجلد البيت ${truncate(absoluteHome, 80)} مش هيتخلق: ${truncate(nearestHome.path, 80)} ملف عادي واقف في الطريق`);
      }
      if (serverMode && profile
        && absoluteHome !== resolve(profile.rootDir)
        && !isInsideDir(profile.rootDir, absoluteHome)) {
        homeProblems.push(`مجلد البيت بره مجلد البيانات (${truncate(absoluteHome, 80)}) — في وضع النشر ده بره الحجم الدائم، فالمهارات المخصصة والإضافات المثبتة وتوكن MCP المولّد وبيوت وكلاء Codex/Copilot هيضيعوا مع إعادة بناء أو نشر الحاوية؛ ظبط HOME جوه مجلد البيانات (${profile.rootDir}) زي الصورة الرسمية (/data/home)`);
      }
      if (homeProblems.length > 0) {
        checks.push(check('home-dir', 'warn', homeProblems.join('؛ ')));
      } else if (serverMode) {
        checks.push(check('home-dir', 'ok',
          `مجلد البيت جوه مجلد البيانات وهيعيش مع إعادة النشر: ${absoluteHome} (المهارات المخصصة والإضافات وتوكن MCP المولّد تحت ~/.openchatcut)`));
      } else {
        checks.push(check('home-dir', 'info', `مجلد البيت المحلي: ${absoluteHome}`));
      }
    }
    if (homeProblems.length > 0 && !rawHome.trim()) {
      checks.push(check('home-dir', 'warn', homeProblems.join('؛ ')));
    }
  }

  // --- custom skills directory override ---------------------------------------
  // OPENCHATCUT_SKILLS_DIR relocates the mirrored custom-skill files away
  // from ~/.openchatcut/skills. The value is taken as-is (keystore-trimmed):
  // relative resolves on the process cwd, and outside the persistent volume
  // the mirrored skills die on redeploy while the home-dir check above
  // still looks clean. Same resolver as the runtime (skills-dir-env.ts).
  // Note: the value can also be saved from the settings UI into the
  // keystore file, which this env-only check cannot see — the unset
  // message says so instead of claiming the default for certain.
  {
    const skillsDir = resolveSkillsDirEnv(env[SKILLS_DIR_ENV], rawHome);
    if (skillsDir.state === 'unset') {
      checks.push(check('skills-dir', 'info',
        `${skillsDir.envName} مش متظبط في البيئة — مجلد المهارات المخصصة الافتراضي تحت مجلد البيت: ${skillsDir.effective} (لو متظبط من واجهة الإعدادات الفحص ده مش بيشوفه)`));
    } else if (!profile) {
      checks.push(check('skills-dir', 'info',
        `مجلد المهارات المخصصة متظبط بـ${skillsDir.envName}: ${resolve(cwd, skillsDir.effective)} — فحص مكانه اتخطّى عشان مجلد البيانات مش سليم`));
    } else {
      const skillsProblems = await persistencePathProblems(
        skillsDir,
        {
          rootDir: profile.rootDir,
          cwd,
          serverMode,
          kind: 'dir',
          outsideConsequence: 'المهارات المخصصة المنسوخة هناك هتضيع',
        },
      );
      if (skillsProblems.length > 0) {
        checks.push(check('skills-dir', 'warn', skillsProblems.join('؛ ')));
      } else {
        checks.push(check('skills-dir', 'ok',
          `مجلد المهارات المخصصة متظبط بـ${skillsDir.envName} وصالح: ${resolve(cwd, skillsDir.effective)}`));
      }
    }
  }

  // --- uploaded-asset directory (MEDIA_DIR) ------------------------------------
  // MEDIA_DIR relocates every uploaded asset. It reaches the runtime
  // through the keystore (trimmed, ~/ expanded, absolute only): a
  // relative value is silently ignored and uploads fall back to the
  // profile default, and a valid absolute path outside the persistent
  // volume loses every asset on redeploy while the data-dir check
  // above still looks clean. Same resolver as the runtime
  // (media-dir-env.ts). The value can also be saved from the settings
  // UI into the keystore file, which this env-only check cannot see —
  // the unset message says so instead of claiming the default.
  {
    const mediaDir = resolveMediaDirEnv(env[MEDIA_DIR_ENV], rawHome);
    if (mediaDir.state === 'invalid') {
      checks.push(check('media-dir', 'warn',
        `${mediaDir.envName}=${truncate(mediaDir.requested ?? '', 80)} مش مسار مطلق — وقت التشغيل بيتم تجاهله بصمت والأصول المرفوعة هتروح للمجلد الافتراضي${profile ? ` (${profile.mediaDir})` : ''}؛ استخدم مسار مطلق (أو ~/…) جوه مجلد البيانات أو شيل المتغير`));
    } else if (mediaDir.state === 'unset') {
      if (!profile) {
        checks.push(check('media-dir', 'info',
          'مجلد الأصول المرفوعة: اتخطّى عشان مجلد البيانات مش سليم'));
      } else if (serverMode
        && resolve(profile.mediaDir) !== resolve(profile.rootDir)
        && !isInsideDir(profile.rootDir, profile.mediaDir)) {
        checks.push(check('media-dir', 'warn',
          `${mediaDir.envName} مش متظبط والمجلد الافتراضي للأصول المرفوعة بره مجلد البيانات (${profile.mediaDir}) — في وضع النشر ده بره الحجم الدائم وكل الأصول المرفوعة هتضيع مع إعادة بناء أو نشر الحاوية؛ ظبط OPENCHATCUT_DATA_DIR على الحجم الدائم أو ${mediaDir.envName} على مسار مطلق جواه (لو متظبط من واجهة الإعدادات الفحص ده مش بيشوفه)`));
      } else {
        checks.push(check('media-dir', 'info',
          `${mediaDir.envName} مش متظبط في البيئة — مجلد الأصول المرفوعة الافتراضي: ${profile.mediaDir} (لو متظبط من واجهة الإعدادات الفحص ده مش بيشوفه)`));
      }
    } else if (!profile) {
      checks.push(check('media-dir', 'info',
        `مجلد الأصول المرفوعة متظبط بـ${mediaDir.envName}: ${mediaDir.effective} — فحص مكانه اتخطّى عشان مجلد البيانات مش سليم`));
    } else if (profile.mode === 'isolated-dev') {
      checks.push(check('media-dir', 'warn',
        `${mediaDir.envName} متظبط بس هيتجاهل — بروفايل التطوير المعزول (isolated dev) ما بيقبلش تجاوز مجلد الأصول، والفعّال هو الافتراضي: ${profile.mediaDir}`));
    } else {
      const mediaProblems = await persistencePathProblems(
        {
          envName: mediaDir.envName,
          state: 'configured',
          requested: mediaDir.requested,
          effective: mediaDir.effective ?? profile.mediaDir,
        },
        {
          rootDir: profile.rootDir,
          cwd,
          serverMode,
          kind: 'dir',
          outsideConsequence: 'كل الأصول المرفوعة هناك هتضيع',
        },
      );
      if (mediaProblems.length > 0) {
        checks.push(check('media-dir', 'warn', mediaProblems.join('؛ ')));
      } else {
        checks.push(check('media-dir', 'ok',
          `مجلد الأصول المرفوعة متظبط بـ${mediaDir.envName} وصالح: ${mediaDir.effective}`));
      }
    }
  }

  // --- built editor ------------------------------------------------------------
  const distDir = options.distDir ?? join(cwd, 'dist');
  const distIndex = join(distDir, 'index.html');
  let distExists = false;
  try { distExists = (await stat(distIndex)).isFile(); } catch { distExists = false; }
  checks.push(distExists
    ? check('dist', 'ok', `الواجهة المبنية موجودة: ${distIndex}`)
    : check('dist', 'warn', `الواجهة المبنية مش موجودة (${distIndex}) — شغّل npm run build (بناء صورة Docker بيعملها تلقائيًا)`));

  // --- media binaries ------------------------------------------------------------
  const checkBinary = options.checkBinary ?? checkMediaBinary;
  // Same resolver the runtime spawns with, fed the checked env (not
  // process.env): blank overrides are ignored there too, so a blank
  // OPENCHATCUT_FFMPEG warns here instead of passing while spawns fail.
  const ffmpegResolution = resolveMediaBinaryEnv('ffmpeg', env);
  const ffprobeResolution = resolveMediaBinaryEnv('ffprobe', env);
  const ffmpegPath = ffmpegResolution.bin;
  const ffprobePath = ffprobeResolution.bin;
  const binaryChecks = await Promise.all([
    Promise.resolve().then(() => checkBinary('ffmpeg', ffmpegPath))
      .catch((error: unknown): MediaBinaryCheck => ({
        name: 'ffmpeg', bin: ffmpegPath, ok: false,
        error: error instanceof Error ? error.message : String(error),
      })),
    Promise.resolve().then(() => checkBinary('ffprobe', ffprobePath))
      .catch((error: unknown): MediaBinaryCheck => ({
        name: 'ffprobe', bin: ffprobePath, ok: false,
        error: error instanceof Error ? error.message : String(error),
      })),
  ]);
  const binaryResolutions = { ffmpeg: ffmpegResolution, ffprobe: ffprobeResolution };
  for (const binary of binaryChecks) {
    const blankVars = binaryResolutions[binary.name].blankOverrideVars;
    const blankNote = blankVars.length
      ? ` — ملحوظة: ${blankVars.join(' و')} متظبط فاضي فاتتجاهل، والفعلي ${truncate(binary.bin, 80)}`
      : '';
    checks.push(binary.ok
      ? check(binary.name, blankVars.length ? 'warn' : 'ok',
        `${binary.name} شغال: ${truncate(binary.version ?? '', 80)}${blankNote}`)
      : check(binary.name, 'error',
        `${binary.name} مش شغال — الاستيراد والتصدير هيقفوا. ${truncate(binary.hint ?? binary.error ?? 'unknown error', 220)}${blankNote}`));
  }
  const ffmpegOk = binaryChecks[0]?.ok === true;
  if (!ffmpegOk) {
    checks.push(check('ffmpeg-libass', 'info', 'فحص libass اتخطّى عشان ffmpeg نفسه مش شغال'));
  } else {
    let hasLibass = false;
    try {
      hasLibass = await (options.checkLibass ?? ffmpegHasLibass)(ffmpegPath);
    } catch {
      hasLibass = false;
    }
    checks.push(hasLibass
      ? check('ffmpeg-libass', 'ok', 'ffmpeg فيه libass — حرق الترجمة العربية على الفيديو هيشتغل')
      : check('ffmpeg-libass', 'warn',
        'ffmpeg من غير libass (فلتر ass/subtitles مش موجود) — حرق الترجمة العربية هيفشل، وباقي الرندر شغال. الصورة الرسمية فيها libass؛ لو مثبّت يدويًا استخدم بناء ffmpeg كامل'));
  }

  // --- resource guardrails ---------------------------------------------------------
  // Effective values come from the runtime resolvers themselves: render
  // concurrency also accepts a percent ("70%") and clamps to the core
  // count, max-active-exports clamps into 1..4, and invalid values fall
  // back instead of crashing — so none of these is ever an error here,
  // and a valid percent must not fail server:check.
  const renderConcurrency = resolveRenderConcurrencyEnv({
    override: env.OPENCHATCUT_RENDER_CONCURRENCY,
  }) as {
    state: 'unset' | 'valid' | 'invalid' | 'clamped';
    effective: number;
    cores: number;
    requested?: number;
    percent?: boolean;
  };
  if (renderConcurrency.state === 'invalid') {
    checks.push(check('render-concurrency', 'warn',
      `OPENCHATCUT_RENDER_CONCURRENCY قيمته فاسدة (لازم رقم صحيح أو نسبة زي 70%) — هتتجاهل ويتحدد التزامن تلقائيًا: تزامن الرندر الفعلي ${renderConcurrency.effective} تبويب في المرة (من ${renderConcurrency.cores} كور متاح)`));
  } else if (renderConcurrency.state === 'clamped') {
    checks.push(check('render-concurrency', 'warn',
      `OPENCHATCUT_RENDER_CONCURRENCY=${renderConcurrency.requested}${renderConcurrency.percent ? '%' : ''} بره الحد — هيتقيّد: تزامن الرندر الفعلي ${renderConcurrency.effective} تبويب في المرة (من ${renderConcurrency.cores} كور متاح)`));
  } else if (renderConcurrency.state === 'valid'
    && (renderConcurrency.effective > 4
      || (!renderConcurrency.percent && (renderConcurrency.requested ?? 0) > 4))) {
    checks.push(check('render-concurrency', 'warn',
      `OPENCHATCUT_RENDER_CONCURRENCY=${renderConcurrency.requested}${renderConcurrency.percent ? '%' : ''} عالي على VPS صغير (المُوصى به ≤ 4) — تزامن الرندر الفعلي ${renderConcurrency.effective} تبويب في المرة، ممكن يضغط الذاكرة والمعالج`));
  } else if (renderConcurrency.state === 'valid') {
    checks.push(check('render-concurrency', 'ok',
      `تزامن الرندر الفعلي OPENCHATCUT_RENDER_CONCURRENCY=${renderConcurrency.requested}${renderConcurrency.percent ? '%' : ''} ← ${renderConcurrency.effective} تبويب في المرة (من ${renderConcurrency.cores} كور متاح)`));
  } else {
    checks.push(check('render-concurrency', 'info',
      `OPENCHATCUT_RENDER_CONCURRENCY مش متظبط — التزامن هيتحدد تلقائيًا حسب الجهاز: حاليًا ${renderConcurrency.effective} تبويب في المرة (من ${renderConcurrency.cores} كور متاح؛ على VPS صغير ظبطه 2)`));
  }

  const maxExports = resolveMaxActiveExportsEnv(env[MAX_ACTIVE_EXPORTS_ENV]);
  if (maxExports.state === 'invalid') {
    checks.push(check('max-active-exports', 'warn',
      `${MAX_ACTIVE_EXPORTS_ENV} قيمته فاسدة (لازم رقم صحيح بين 1 و${MAX_MAX_ACTIVE_EXPORTS}) — هتتجاهل ويتستخدم الافتراضي: تصدير تقيل فعلي ${maxExports.effective} في المرة`));
  } else if (maxExports.state === 'clamped') {
    checks.push(check('max-active-exports', 'warn',
      `${MAX_ACTIVE_EXPORTS_ENV}=${maxExports.requested} بره الحد 1..${MAX_MAX_ACTIVE_EXPORTS} — هيتقيّد عند ${maxExports.effective}: تصدير تقيل فعلي ${maxExports.effective} في المرة`));
  } else if (maxExports.state === 'valid' && maxExports.effective > 2) {
    checks.push(check('max-active-exports', 'warn',
      `${MAX_ACTIVE_EXPORTS_ENV}=${maxExports.effective} عالي على VPS صغير (المُوصى به ≤ 2) — تصدير تقيل فعلي ${maxExports.effective} في المرة، ممكن يضغط الذاكرة والمعالج`));
  } else if (maxExports.state === 'valid') {
    checks.push(check('max-active-exports', 'ok',
      `تصدير تقيل فعلي ${MAX_ACTIVE_EXPORTS_ENV}=${maxExports.effective} في المرة (الحد 1..${MAX_MAX_ACTIVE_EXPORTS})`));
  } else {
    checks.push(check('max-active-exports', 'info',
      `${MAX_ACTIVE_EXPORTS_ENV} مش متظبط — الافتراضي تصدير تقيل واحد في المرة (الحد 1..${MAX_MAX_ACTIVE_EXPORTS})`));
  }

  // --- per-file upload cap -----------------------------------------------------
  // A typo silently falls back to the 20 GiB default, and even a valid
  // cap above the free disk lets one upload fill the volume — both are
  // worth a warning before first deploy, never an error (server runs).
  const uploadCap = resolveUploadMaxBytesEnv(env[UPLOAD_MAX_BYTES_ENV]);
  const uploadCapText = formatBytes(uploadCap.effective);
  if (uploadCap.state === 'invalid') {
    checks.push(check('upload-max-bytes', 'warn',
      `${UPLOAD_MAX_BYTES_ENV} قيمته فاسدة (لازم رقم بايت موجب) — هتتجاهل ويرجع الافتراضي: حد رفع الملف الواحد الفعلي ${uploadCapText}`));
  } else if (diskFreeBytes !== null && uploadCap.effective > diskFreeBytes) {
    checks.push(check('upload-max-bytes', 'warn',
      `حد رفع الملف الواحد الفعلي ${uploadCapText}${uploadCap.state === 'unset' ? ` (الافتراضي، ${UPLOAD_MAX_BYTES_ENV} مش متظبط)` : ''} أكبر من المساحة الفاضية على قرص البيانات (${formatBytes(diskFreeBytes)}) — رفع واحد ممكن يملأ القرص؛ نزّل ${UPLOAD_MAX_BYTES_ENV} أو كبّر القرص`));
  } else if (uploadCap.state === 'valid') {
    checks.push(check('upload-max-bytes', 'ok',
      `حد رفع الملف الواحد الفعلي ${UPLOAD_MAX_BYTES_ENV}=${uploadCap.effective} بايت (${uploadCapText})`));
  } else {
    checks.push(check('upload-max-bytes', 'info',
      `${UPLOAD_MAX_BYTES_ENV} مش متظبط — حد رفع الملف الواحد الافتراضي ${formatBytes(DEFAULT_UPLOAD_MAX_BYTES)} (على قرص صغير نزّله)`));
  }

  // --- resumable (multipart) upload limits ----------------------------------
  // The five UPLOAD_MULTIPART_* knobs used to fall back silently: a typo
  // restored the 2x per-file total cap, and a total below the per-file
  // cap made large resumable uploads impossible despite UPLOAD_MAX_BYTES
  // allowing them (session creation rejects size > total). One combined
  // warn lists every problem; never an error (the server still runs).
  const multipart = resolveMultipartLimitsEnv(env, uploadCap.effective);
  const multipartProblems: string[] = [];
  for (const knob of multipart.knobs) {
    if (knob.state === 'invalid') {
      multipartProblems.push(
        `${knob.envName} قيمته فاسدة (لازم رقم موجب) — هتتجاهل ويتستخدم الافتراضي ${knob.defaultValue}`);
    } else if (knob.state === 'clamped') {
      multipartProblems.push(
        `${knob.envName} أكبر من الحد الآمن — هيتقيّد عند ${knob.effective}`);
    }
  }
  if (multipart.limits.maxBytes < uploadCap.effective) {
    multipartProblems.push(
      `سقف الرفع المجزأ الكلي ${formatBytes(multipart.limits.maxBytes)} أصغر من حد رفع الملف الواحد ${uploadCapText} — أي ملف أكبر من السقف الكلي هيترفض رغم إن حد الملف الواحد سامح بيه؛ كبّر ${MULTIPART_MAX_BYTES_ENV} أو نزّل ${UPLOAD_MAX_BYTES_ENV}`);
  }
  if (diskFreeBytes !== null && multipart.limits.maxBytes > diskFreeBytes) {
    multipartProblems.push(
      `سقف الرفع المجزأ الكلي الفعلي ${formatBytes(multipart.limits.maxBytes)}${multipart.knobs.some((knob) => knob.envName === MULTIPART_MAX_BYTES_ENV && knob.state === 'unset') ? ' (الافتراضي ضعف حد الملف الواحد)' : ''} أكبر من المساحة الفاضية على قرص البيانات (${formatBytes(diskFreeBytes)}) — جلسات رفع متزامنة ممكن تملأ القرص؛ نزّل ${MULTIPART_MAX_BYTES_ENV} أو كبّر القرص`);
  }
  if (multipartProblems.length > 0) {
    checks.push(check('upload-multipart-limits', 'warn', multipartProblems.join('؛ ')));
  } else if (multipart.anyConfigured) {
    checks.push(check('upload-multipart-limits', 'ok',
      `حدود الرفع المجزأ الفعلية: سقف كلي ${formatBytes(multipart.limits.maxBytes)}، ${multipart.limits.maxSessions} جلسة في المرة، مهلة خمول ${Math.round(multipart.limits.idleTtlMs / 60_000)} دقيقة وقصوى ${Math.round(multipart.limits.absoluteTtlMs / 3_600_000)} ساعة`));
  } else {
    checks.push(check('upload-multipart-limits', 'info',
      `متغيرات UPLOAD_MULTIPART_* مش متظبطة — الافتراضي سقف كلي ${formatBytes(multipart.limits.maxBytes)} (ضعف حد الملف الواحد)، ${multipart.limits.maxSessions} جلسة، مهلة خمول ${Math.round(multipart.limits.idleTtlMs / 60_000)} دقيقة وقصوى ${Math.round(multipart.limits.absoluteTtlMs / 3_600_000)} ساعة`));
  }

  // --- preview-derivative cache cap -----------------------------------------
  // MEDIA_PREVIEW_MAX_BYTES used to fall back silently: a typo restored
  // the 512 MiB default, a sub-byte value floored to a 0-byte cap (now
  // invalid in the shared resolver), and a tiny valid cap makes pruning
  // evict nearly every derivative so previews regenerate constantly.
  // A cap above the free disk lets the cache fill the volume. One
  // combined warn lists every problem; never an error (server runs).
  const previewCache = resolvePreviewCacheMaxBytesEnv(env[PREVIEW_CACHE_MAX_BYTES_ENV]);
  const previewCacheProblems: string[] = [];
  if (previewCache.state === 'invalid') {
    previewCacheProblems.push(
      `${PREVIEW_CACHE_MAX_BYTES_ENV} قيمته فاسدة (لازم رقم بايت موجب ≥ 1) — هتتجاهل ويرجع الافتراضي ${formatBytes(previewCache.defaultValue)}`);
  } else if (previewCache.state === 'clamped') {
    previewCacheProblems.push(
      `${PREVIEW_CACHE_MAX_BYTES_ENV} أكبر من الحد الآمن — هيتقيّد عند ${previewCache.effective} بايت`);
  }
  if (previewCache.effective < MIN_RECOMMENDED_PREVIEW_CACHE_BYTES) {
    previewCacheProblems.push(
      `سقف كاش المعاينة الفعلي ${formatBytes(previewCache.effective)} صغير جدًا (المُوصى به ≥ ${formatBytes(MIN_RECOMMENDED_PREVIEW_CACHE_BYTES)}) — التنضيف هيمسح أغلب مشتقات المعاينة (بروكسي/فيلم‌ستريب/موجة) والمعاينات هتتولّد من جديد على طول وتضغط المعالج؛ كبّر ${PREVIEW_CACHE_MAX_BYTES_ENV}`);
  }
  if (diskFreeBytes !== null && previewCache.effective > diskFreeBytes) {
    previewCacheProblems.push(
      `سقف كاش المعاينة الفعلي ${formatBytes(previewCache.effective)}${previewCache.state === 'unset' ? ` (الافتراضي، ${PREVIEW_CACHE_MAX_BYTES_ENV} مش متظبط)` : ''} أكبر من المساحة الفاضية على قرص البيانات (${formatBytes(diskFreeBytes)}) — الكاش ممكن يملأ القرص؛ نزّل ${PREVIEW_CACHE_MAX_BYTES_ENV} أو كبّر القرص`);
  }
  if (previewCacheProblems.length > 0) {
    checks.push(check('preview-cache-limit', 'warn', previewCacheProblems.join('؛ ')));
  } else if (previewCache.state === 'valid') {
    checks.push(check('preview-cache-limit', 'ok',
      `سقف كاش مشتقات المعاينة الفعلي ${PREVIEW_CACHE_MAX_BYTES_ENV}=${previewCache.effective} بايت (${formatBytes(previewCache.effective)})`));
  } else {
    checks.push(check('preview-cache-limit', 'info',
      `${PREVIEW_CACHE_MAX_BYTES_ENV} مش متظبط — سقف كاش مشتقات المعاينة الافتراضي ${formatBytes(previewCache.defaultValue)} (على قرص صغير نزّله)`));
  }

  // CPU guardrails: invalid values never crash or unbound the server —
  // the resolvers fall back/clamp (they are the source of truth for the
  // effective values). Warn so a typo is visible here instead of silently
  // running different CPU limits than intended. The raw invalid value is
  // never echoed.
  const derivative = resolveDerivativeConcurrencyEnv(env as NodeJS.ProcessEnv);
  if (derivative.state === 'invalid') {
    checks.push(check('derivative-concurrency', 'warn',
      `${DERIVATIVE_CONCURRENCY_ENV} قيمته فاسدة (لازم رقم صحيح بين ${MIN_DERIVATIVE_CONCURRENCY} و${MAX_DERIVATIVE_CONCURRENCY}) — هتتجاهل ويتستخدم الافتراضي ${derivative.defaultValue}: تزامن مهام المعاينة الفعلي ${derivative.effective} شغلانة في المرة`));
  } else if (derivative.state === 'clamped') {
    checks.push(check('derivative-concurrency', 'warn',
      `${DERIVATIVE_CONCURRENCY_ENV}=${derivative.requested} بره الحد ${MIN_DERIVATIVE_CONCURRENCY}..${MAX_DERIVATIVE_CONCURRENCY} — هيتقيّد عند ${derivative.effective}: تزامن مهام المعاينة الفعلي ${derivative.effective} شغلانة في المرة`));
  } else if (derivative.state === 'valid') {
    checks.push(check('derivative-concurrency', 'ok',
      `تزامن مهام المعاينة الفعلي ${DERIVATIVE_CONCURRENCY_ENV}=${derivative.effective} شغلانة في المرة (الحد ${MIN_DERIVATIVE_CONCURRENCY}..${MAX_DERIVATIVE_CONCURRENCY})`));
  } else {
    checks.push(check('derivative-concurrency', 'info',
      `${DERIVATIVE_CONCURRENCY_ENV} مش متظبط — تزامن مهام المعاينة (بروكسي/فيلم‌ستريب/موجة صوت) الافتراضي ${derivative.effective} شغلانة في المرة (الحد ${MIN_DERIVATIVE_CONCURRENCY}..${MAX_DERIVATIVE_CONCURRENCY})`));
  }

  const ffmpegThreads = resolveFfmpegThreadsEnv(undefined, env as NodeJS.ProcessEnv);
  if (ffmpegThreads.state === 'invalid') {
    checks.push(check('ffmpeg-threads', 'warn',
      `${FFMPEG_THREADS_ENV} قيمته فاسدة (لازم رقم ≥ 1) — هتتجاهل ويرجع الافتراضي: خيوط ffmpeg الفعلية ${ffmpegThreads.effective} من ${ffmpegThreads.cores} كور متاح`));
  } else if (ffmpegThreads.state === 'clamped') {
    checks.push(check('ffmpeg-threads', 'warn',
      `${FFMPEG_THREADS_ENV}=${ffmpegThreads.requested} أكبر من الكورز المتاحة (${ffmpegThreads.cores}) — هيتقيّد عند ${ffmpegThreads.effective}: خيوط ffmpeg الفعلية ${ffmpegThreads.effective}`));
  } else if (ffmpegThreads.state === 'valid') {
    checks.push(check('ffmpeg-threads', 'ok',
      `خيوط ffmpeg الفعلية ${FFMPEG_THREADS_ENV}=${ffmpegThreads.effective} (من ${ffmpegThreads.cores} كور متاح)`));
  } else {
    checks.push(check('ffmpeg-threads', 'info',
      `${FFMPEG_THREADS_ENV} مش متظبط — خيوط ffmpeg الافتراضية ${ffmpegThreads.effective} من ${ffmpegThreads.cores} كور متاح (75% من الكورز، وحدّها عدد الكورز)`));
  }

  // --- hardware H.264 encoding -----------------------------------------------------
  // All three knobs are silently ignored when mistyped (disable accepts
  // only 1/true/yes with no trim, an unknown forced encoder falls back to
  // auto-detect, a malformed VAAPI device falls back to the default
  // render node), and disable silently wins over a forced encoder.
  // resolveHardwareEncodingEnv reuses the runtime helpers, so the
  // effective behaviour reported here is the one encoder selection runs.
  // Values are not secrets; mistyped ones are echoed truncated so the
  // typo is visible.
  const hwEncoding = resolveHardwareEncodingEnv(env);
  const hwProblems: string[] = [];
  if (hwEncoding.disable.state === 'invalid') {
    hwProblems.push(`${hwEncoding.disable.envName}=${truncate(hwEncoding.disable.requested ?? '', 40)} مش قيمة معروفة (التعطيل بيقبل 1 أو true أو yes بس، من غير مسافات) — هتتجاهل وترميز العتاد يفضل شغال بالكشف التلقائي`);
  }
  if (hwEncoding.encoder.state === 'invalid') {
    hwProblems.push(`${hwEncoding.encoder.envName}=${truncate(hwEncoding.encoder.requested ?? '', 40)} مش مرمّز معروف (المقبول: h264_videotoolbox أو h264_nvenc أو h264_qsv أو h264_amf أو h264_vaapi أو libx264) — هتتجاهل ويرجع الكشف التلقائي عن مرمّز عتادي`);
  }
  if (hwEncoding.vaapiDevice.state === 'invalid') {
    hwProblems.push(`${hwEncoding.vaapiDevice.envName}=${truncate(hwEncoding.vaapiDevice.requested ?? '', 40)} مش مسار render node صالح (الشكل /dev/dri/renderD وبعده رقم) — هتتجاهل ويتستخدم الافتراضي ${hwEncoding.vaapiDevice.effective}`);
  }
  if (hwEncoding.forcedEncoderIgnored) {
    hwProblems.push(`${hwEncoding.disable.envName} معطّل ترميز العتاد و${hwEncoding.encoder.envName}=${hwEncoding.encoder.effective} مفروض في نفس الوقت — التعطيل بيكسب والمرمّز المفروض هيتجاهل (الترميز برمجي libx264)؛ شيل واحد منهم`);
  }
  if (hwProblems.length > 0) {
    checks.push(check('hardware-encoding', 'warn', hwProblems.join('؛ ')));
  } else if (hwEncoding.disable.state === 'valid'
    || hwEncoding.encoder.state === 'valid'
    || hwEncoding.vaapiDevice.state === 'valid') {
    const hwParts: string[] = [];
    if (hwEncoding.disable.disabled) {
      hwParts.push(`ترميز العتاد معطّل بـ${hwEncoding.disable.envName}=${hwEncoding.disable.requested} — الترميز برمجي libx264 دايمًا`);
    }
    if (hwEncoding.encoder.effective) {
      hwParts.push(`المرمّز المفروض ${hwEncoding.encoder.envName}=${hwEncoding.encoder.effective}${hwEncoding.encoder.effective === 'libx264' ? ' (برمجي)' : ' (عتادي، ولو فشل التجريب بيتراجع لـlibx264)'}`);
    }
    if (hwEncoding.vaapiDevice.state === 'valid') {
      hwParts.push(`جهاز VAAPI الفعلي ${hwEncoding.vaapiDevice.envName}=${hwEncoding.vaapiDevice.effective}`);
    }
    checks.push(check('hardware-encoding', 'ok', hwParts.join('؛ ')));
  } else {
    checks.push(check('hardware-encoding', 'info',
      `إعدادات ترميز العتاد مش متظبطة — الكشف التلقائي عن مرمّز H.264 عتادي شغال، ولو مفيش مرمّز شغال هيتراجع للبرمجي libx264 (تتظبط بـ${hwEncoding.disable.envName} و${hwEncoding.encoder.envName} و${hwEncoding.vaapiDevice.envName})`));
  }


  // --- render env overrides (CC_RENDER_*) -----------------------------------
  // The four diagnosis/tuning switches of the headless render pipeline all
  // fall back silently when mistyped: CC_RENDER_GL matches exactly (a stray
  // space or capital in a Coolify form keeps the platform backend, so
  // 'swangle' for a GPU-less box never engages), an unknown decoder keeps
  // the platform default, a non-numeric frame timeout keeps 600s, and a
  // non-numeric cache budget keeps Remotion's default. The resolvers are
  // the runtime's own, so the effective values reported are the ones the
  // render spawns with. Values are not secrets; mistyped ones are echoed
  // truncated so the typo is visible.
  const renderGl = resolveRenderGlEnv({ override: env.CC_RENDER_GL });
  const renderDecoder = resolveServerVideoDecoderEnv({ override: env.CC_RENDER_VIDEO_DECODER });
  const renderTimeout = resolveRenderTimeoutEnv(env.CC_RENDER_TIMEOUT_MS);
  const renderCache = resolveOffthreadCacheEnv(env.CC_RENDER_OFFTHREAD_CACHE_BYTES);
  const renderProblems: string[] = [];
  if (renderGl.state === 'blank') {
    renderProblems.push(`${renderGl.envName} فاضي — هيتجاهل وباك إند GL الفعلي ${renderGl.effective}؛ شيل المتغير أو حط قيمة صالحة (${RENDER_GL_BACKENDS.join(' أو ')})`);
  } else if (renderGl.state === 'invalid') {
    renderProblems.push(`${renderGl.envName}=${truncate(renderGl.requested ?? '', 40)} مش باك إند معروف (المقبول بالحرف من غير مسافات أو حروف كبيرة: ${RENDER_GL_BACKENDS.join(' أو ')}) — هيتجاهل وباك إند GL الفعلي ${renderGl.effective}`);
  }
  if (renderDecoder.state === 'blank') {
    renderProblems.push(`${renderDecoder.envName} فاضي — هيتجاهل ومفكك الفيديو الفعلي ${renderDecoder.effective}؛ شيل المتغير أو حط webcodecs أو offthread`);
  } else if (renderDecoder.state === 'invalid') {
    renderProblems.push(`${renderDecoder.envName}=${truncate(renderDecoder.requested ?? '', 40)} مش مفكك معروف (المقبول: webcodecs أو offthread) — هيتجاهل ومفكك الفيديو الفعلي ${renderDecoder.effective}`);
  }
  if (renderTimeout.state === 'blank') {
    renderProblems.push(`${renderTimeout.envName} فاضي — هيتجاهل ومهلة الفريم الفعلية ${renderTimeout.effective / 1000} ثانية؛ شيل المتغير أو حط رقم مللي ثانية`);
  } else if (renderTimeout.state === 'invalid') {
    renderProblems.push(`${renderTimeout.envName}=${truncate(renderTimeout.requested ?? '', 40)} مش رقم مللي ثانية موجب — هيتجاهل ومهلة الفريم الفعلية ${renderTimeout.effective / 1000} ثانية`);
  } else if (renderTimeout.state === 'clamped') {
    renderProblems.push(`${renderTimeout.envName}=${renderTimeout.requested} بره الحد ${MIN_RENDER_TIMEOUT_MS}..${MAX_RENDER_TIMEOUT_MS} مللي ثانية — هيتقيّد ومهلة الفريم الفعلية ${renderTimeout.effective / 1000} ثانية`);
  }
  if (renderCache.state === 'blank') {
    renderProblems.push(`${renderCache.envName} فاضي — هيتجاهل وكاش فريمات الـcompositor على افتراضي Remotion؛ شيل المتغير أو حط رقم بايت`);
  } else if (renderCache.state === 'invalid') {
    renderProblems.push(`${renderCache.envName}=${truncate(renderCache.requested ?? '', 40)} مش رقم بايت موجب — هيتجاهل وكاش فريمات الـcompositor على افتراضي Remotion`);
  } else if (renderCache.state === 'valid'
    && renderCache.effective !== null
    && renderCache.effective < MIN_RECOMMENDED_OFFTHREAD_CACHE_BYTES) {
    renderProblems.push(`كاش فريمات الـcompositor الفعلي ${renderCache.envName}=${formatBytes(renderCache.effective)} صغير جدًا (المُوصى به ≥ ${formatBytes(MIN_RECOMMENDED_OFFTHREAD_CACHE_BYTES)}) — أصغر من فريم مفكوك واحد فالـcompositor ممكن يطرد الفريم اللي راجع بيه والرندر يقع بـ"No frame found"؛ كبّر القيمة أو شيل المتغير`);
  }
  if (renderProblems.length > 0) {
    checks.push(check('render-env-overrides', 'warn', renderProblems.join('؛ ')));
  } else if (renderGl.state === 'valid' || renderDecoder.state === 'valid'
    || renderTimeout.state === 'valid' || renderCache.state === 'valid') {
    const renderParts: string[] = [];
    if (renderGl.state === 'valid') renderParts.push(`باك إند GL الفعلي ${renderGl.envName}=${renderGl.effective}`);
    if (renderDecoder.state === 'valid') renderParts.push(`مفكك الفيديو الفعلي ${renderDecoder.envName}=${renderDecoder.effective}`);
    if (renderTimeout.state === 'valid') renderParts.push(`مهلة الفريم الفعلية ${renderTimeout.envName}=${renderTimeout.effective / 1000} ثانية`);
    if (renderCache.state === 'valid' && renderCache.effective !== null) {
      renderParts.push(`كاش فريمات الـcompositor الفعلي ${renderCache.envName}=${formatBytes(renderCache.effective)}`);
    }
    checks.push(check('render-env-overrides', 'ok', renderParts.join('؛ ')));
  } else {
    checks.push(check('render-env-overrides', 'info',
      `تجاوزات الرندر مش متظبطة — باك إند GL الافتراضي ${renderGl.effective}، مفكك الفيديو ${renderDecoder.effective}، مهلة الفريم ${renderTimeout.effective / 1000} ثانية، وكاش فريمات الـcompositor على افتراضي Remotion (تتظبط بـ${renderGl.envName} و${renderDecoder.envName} و${renderTimeout.envName} و${renderCache.envName} — قيمة غلط في أي واحد بتتجاهل بصمت وقت الرندر وبتظهر هنا تحذير)`));
  }

  // --- render paths (browser / bundle / compositor binaries) ----------------------
  // The four filesystem paths the render pipeline is pointed at used to
  // pass through verbatim and only fail at export time: a browser path
  // with a stray space or a typo fails when the browser opens, a wrong
  // bundle directory fails the first render's uploads relink, and a
  // binaries directory missing remotion/ffmpeg/ffprobe fails when the
  // compositor spawns. The resolvers are the runtime's own
  // (render-paths.mjs: trimmed, ~/ expanded, blank counts as unset), and
  // a configured path is checked against the real filesystem here.
  // Paths are not secrets; a mistyped one is echoed truncated.
  {
    const renderPaths = [
      { resolution: resolveBrowserExecutableEnv({ override: env.CC_BROWSER_EXECUTABLE, homeDir: rawHome }), kind: 'browser' as const },
      { resolution: resolveRemotionBundleEnv({ override: env.CC_REMOTION_BUNDLE, homeDir: rawHome }), kind: 'bundle' as const },
      { resolution: resolveBinariesDirectoryEnv({ override: env.CC_REMOTION_BINARIES_DIR, homeDir: rawHome }), kind: 'binaries' as const },
      { resolution: resolveHardwareBinariesDirectoryEnv({ override: env.CC_REMOTION_HARDWARE_BINARIES_DIR, homeDir: rawHome }), kind: 'binaries' as const },
    ];
    const pathPlatform = options.platform ?? process.platform;
    const pathProblems: string[] = [];
    const pathParts: string[] = [];
    for (const { resolution, kind } of renderPaths) {
      const { envName, effective } = resolution;
      if (resolution.state === 'blank') {
        pathProblems.push(`${envName} فاضي — هيتجاهل كأنه مش متظبط والرندر هيمشي بالافتراضي؛ شيل المتغير أو حط مسار صالح`);
        continue;
      }
      if (resolution.state !== 'configured' || !effective) continue;
      const absolute = resolve(cwd, effective);
      if (resolution.relative) {
        pathProblems.push(`${envName}=${truncate(effective, 80)} مسار نسبي — هيتحل على مجلد تشغيل العملية ويدّي ${truncate(absolute, 80)}، وده بيتغير حسب مكان الإطلاق؛ استخدم مسار مطلق`);
      }
      const info = await stat(absolute).catch(() => null);
      if (!info) {
        pathProblems.push(kind === 'browser'
          ? `${envName} بيشاور على ملف مش موجود (${truncate(absolute, 80)}) — المتصفح مش هيفتح وقت التصدير؛ صلّح المسار أو شيل المتغير عشان Remotion يجيب متصفحه بنفسه`
          : kind === 'bundle'
            ? `${envName} بيشاور على مجلد مش موجود (${truncate(absolute, 80)}) — أول رندر هيقع وهو بيربط media/uploads جواه؛ صلّح المسار أو شيل المتغير عشان الـbundle يتبني تلقائيًا`
            : `${envName} بيشاور على مجلد مش موجود (${truncate(absolute, 80)}) — الـcompositor مش هيشتغل وقت الرندر؛ صلّح المسار أو شيل المتغير عشان Remotion يستخدم حزمة الـcompositor بتاعته`);
        continue;
      }
      if (kind === 'browser') {
        if (info.isDirectory()) {
          pathProblems.push(`${envName} بيشاور على مجلد مش ملف تنفيذي (${truncate(absolute, 80)}) — المتصفح مش هيفتح وقت التصدير`);
        } else if (pathPlatform !== 'win32' && !(await access(absolute, constants.X_OK).then(() => true, () => false))) {
          pathProblems.push(`${envName} بيشاور على ملف مش قابل للتنفيذ (${truncate(absolute, 80)}) — راجع صلاحية التنفيذ (chmod +x) أو صلّح المسار`);
        } else {
          pathParts.push(`متصفح الرندر ${envName} ← ${truncate(absolute, 80)}`);
        }
      } else if (!info.isDirectory()) {
        pathProblems.push(`${envName} بيشاور على ملف عادي مش مجلد (${truncate(absolute, 80)}) — ${kind === 'bundle' ? 'ربط media/uploads جواه هيفشل وقت أول رندر' : 'الـcompositor مش هيشتغل منه وقت الرندر'}`);
      } else if (kind === 'bundle') {
        if (!(await isWritable(absolute))) {
          pathProblems.push(`${envName} بيشاور على مجلد مش قابل للكتابة (${truncate(absolute, 80)}) — ربط media/uploads جواه هيفشل وقت أول رندر؛ راجع الصلاحيات`);
        } else {
          pathParts.push(`مجلد الـbundle الجاهز ${envName} ← ${truncate(absolute, 80)}`);
        }
      } else {
        // Same completeness bar as the packaged mirror (desktop/remotion-binaries.ts ready()).
        const missing: string[] = [];
        for (const name of ['remotion', 'ffmpeg', 'ffprobe']) {
          const binary = pathPlatform === 'win32' ? `${name}.exe` : name;
          const binaryInfo = await stat(join(absolute, binary)).catch(() => null);
          if (!binaryInfo?.isFile()) missing.push(binary);
        }
        if (missing.length > 0) {
          pathProblems.push(`${envName} مجلد ناقص (${truncate(absolute, 80)}) — مش موجود جواه: ${missing.join(' و')}، والرندر هيقع وقت ما الـcompositor يشتغل؛ كمّل المجلد أو شيل المتغير`);
        } else {
          pathParts.push(`${envName === 'CC_REMOTION_HARDWARE_BINARIES_DIR' ? 'مجلد binaries العتاد' : 'مجلد binaries الـcompositor'} ${envName} ← ${truncate(absolute, 80)}`);
        }
      }
    }
    const configuredPaths = renderPaths.filter(({ resolution }) => resolution.state === 'configured');
    if (pathProblems.length > 0) {
      checks.push(check('render-paths', 'warn', pathProblems.join('؛ ')));
    } else if (configuredPaths.length > 0) {
      const hardware = renderPaths[3].resolution;
      const stock = renderPaths[2].resolution;
      if (hardware.state === 'unset' && stock.state === 'configured') {
        pathParts.push('مجلد binaries العتاد مش متظبط — المحاولة العتادية هتستخدم مجلد الـcompositor العادي');
      }
      checks.push(check('render-paths', 'ok', `مسارات الرندر المتظبطة صالحة: ${pathParts.join('؛ ')}`));
    } else {
      checks.push(check('render-paths', 'info',
        `مسارات الرندر مش متظبطة — Remotion بيجيب متصفحه بنفسه وبيبني الـbundle بنفسه وبيستخدم حزمة الـcompositor بتاعته (تتظبط بـ${renderPaths.map(({ resolution }) => resolution.envName).join(' و')} — مسار غلط في أي واحد بيبان هنا تحذير بدل ما يقع وقت التصدير)`));
    }
  }

  // --- CapCut/JianYing exporter CLI (CAPCUT_CLI) ----------------------------------
  // The exporter spawns CAPCUT_CLI as-is: a path runs directly, anything
  // else is an npm package spec npx fetches at export time. A blank value
  // used to be truthy and win over the pinned default (npx ran '   '), a
  // path with surrounding spaces was spawned verbatim (ENOENT), and a
  // wrong path or an unpinned spec only surfaced at export. Same resolver
  // as the runtime (capcut-command.ts: trimmed, blank counts as unset),
  // and a configured path is checked against the real filesystem here.
  // The value is not a secret; a mistyped one is echoed truncated.
  {
    const capcutCli = resolveCapcutCliEnv(env);
    if (capcutCli.state === 'unset') {
      checks.push(check('capcut-cli', 'info',
        `${capcutCli.envName} مش متظبط — تصدير CapCut/剪映 هيشغّل الحزمة المثبّتة ${capcutCli.effective} عبر npx (أول تصدير هيجيبها من npm؛ يتظبط بـ${capcutCli.envName} على مسار ملف تنفيذي محلي أو حزمة تانية)`));
    } else if (capcutCli.state === 'blank') {
      checks.push(check('capcut-cli', 'warn',
        `${capcutCli.envName} فاضي — هيتجاهل كأنه مش متظبط وتصدير CapCut/剪映 هيشغّل الحزمة المثبّتة ${capcutCli.effective} عبر npx؛ شيل المتغير أو حط مسار ملف تنفيذي أو حزمة مثبّتة الإصدار`));
    } else if (!capcutCli.pathLike) {
      checks.push(capcutCli.pinned
        ? check('capcut-cli', 'ok',
          `تصدير CapCut/剪映 متظبط بـ${capcutCli.envName} على حزمة مثبّتة الإصدار ${truncate(capcutCli.effective, 80)} — npx هيجيبها وقت التصدير`)
        : check('capcut-cli', 'warn',
          `${capcutCli.envName}=${truncate(capcutCli.effective, 80)} حزمة من غير إصدار مثبّت — npx هيجيب ويشغّل أحدث إصدار على npm وقت التصدير، وإصدار جديد مكسور أو غير مراجَع هيتنفذ على الجهاز؛ ثبّت الإصدار زي ${truncate(capcutCli.effective.split('@')[0], 60)}@x.y.z أو شيل المتغير عشان الافتراضي المثبّت يشتغل`));
    } else {
      const capcutPlatform = options.platform ?? process.platform;
      const absolute = resolve(cwd, capcutCli.effective);
      const problems: string[] = [];
      if (!isAbsolute(capcutCli.effective)) {
        problems.push(`${capcutCli.envName}=${truncate(capcutCli.effective, 80)} مسار نسبي — هيتحل على مجلد تشغيل العملية ويدّي ${truncate(absolute, 80)}، وده بيتغير حسب مكان الإطلاق؛ استخدم مسار مطلق`);
      }
      const info = await stat(absolute).catch(() => null);
      if (!info) {
        problems.push(`${capcutCli.envName} بيشاور على ملف مش موجود (${truncate(absolute, 80)}) — تصدير CapCut/剪映 هيقع وقت ما يشتغل؛ صلّح المسار أو شيل المتغير عشان الحزمة المثبّتة تشتغل عبر npx`);
      } else if (info.isDirectory()) {
        problems.push(`${capcutCli.envName} بيشاور على مجلد مش ملف تنفيذي (${truncate(absolute, 80)}) — تصدير CapCut/剪映 هيقع وقت ما يشتغل`);
      } else if (capcutPlatform !== 'win32'
        && !(await access(absolute, constants.X_OK).then(() => true, () => false))) {
        problems.push(`${capcutCli.envName} بيشاور على ملف مش قابل للتنفيذ (${truncate(absolute, 80)}) — راجع صلاحية التنفيذ (chmod +x) أو صلّح المسار`);
      }
      checks.push(problems.length > 0
        ? check('capcut-cli', 'warn', problems.join('؛ '))
        : check('capcut-cli', 'ok',
          `تصدير CapCut/剪映 متظبط بـ${capcutCli.envName} على ملف تنفيذي صالح: ${truncate(absolute, 80)}`));
    }
  }

  // --- local transcription CLI (OPENCHATCUT_WHISPER_CLI) ----------------------------
  // Local ASR spawns whisperCliBin(): a configured override verbatim
  // (trimmed), else the bundled public/whisper-cli/<platform>/ binary.
  // A blank value was silently ignored, a wrong/relative/non-executable
  // path only failed at transcription time, and a missing bundled
  // binary resolved to a nonexistent candidate path with no signal at
  // all. Same resolver as the runtime (media-binaries.ts), and a
  // configured path is checked against the real filesystem here. The
  // value is not a secret; a mistyped one is echoed truncated.
  {
    const whisperCli = resolveWhisperCliEnv(env, options.whisperCliCandidates);
    const bundledFix = `شغّل npm run sync:whisper-cli عشان الباينري المدمج يتنزّل، أو ظبط ${whisperCli.envName} على مسار مطلق لملف whisper-cli تنفيذي`;
    if (whisperCli.state === 'unset' && whisperCli.bundledExists) {
      checks.push(check('whisper-cli', 'ok',
        `التفريغ الصوتي المحلي (ASR) هيستخدم whisper-cli المدمج: ${truncate(whisperCli.bundled, 80)} (${whisperCli.envName} مش متظبط)`));
    } else if (whisperCli.state === 'unset') {
      checks.push(check('whisper-cli', 'warn',
        `${whisperCli.envName} مش متظبط والباينري المدمج مش موجود (${truncate(whisperCli.bundled, 80)}) — التفريغ الصوتي المحلي (ASR) هيقع وقت ما يشتغل؛ ${bundledFix}`));
    } else if (whisperCli.state === 'blank') {
      checks.push(check('whisper-cli', 'warn',
        `${whisperCli.envName} فاضي — هيتجاهل كأنه مش متظبط والتفريغ الصوتي المحلي (ASR) ${whisperCli.bundledExists
          ? `هيستخدم whisper-cli المدمج: ${truncate(whisperCli.bundled, 80)}`
          : `هيقع لأن الباينري المدمج مش موجود (${truncate(whisperCli.bundled, 80)})`}; شيل المتغير أو حط مسار مطلق لملف تنفيذي${whisperCli.bundledExists ? '' : ` — و${bundledFix}`}`));
    } else {
      const whisperPlatform = options.platform ?? process.platform;
      const absolute = resolve(cwd, whisperCli.effective);
      const problems: string[] = [];
      if (!isAbsolute(whisperCli.effective)) {
        problems.push(`${whisperCli.envName}=${truncate(whisperCli.effective, 80)} مسار نسبي — هيتحل على مجلد تشغيل العملية ويدّي ${truncate(absolute, 80)}، وده بيتغير حسب مكان الإطلاق؛ استخدم مسار مطلق`);
      }
      const info = await stat(absolute).catch(() => null);
      if (!info) {
        problems.push(`${whisperCli.envName} بيشاور على ملف مش موجود (${truncate(absolute, 80)}) — التفريغ الصوتي المحلي (ASR) هيقع وقت ما يشتغل؛ صلّح المسار أو شيل المتغير عشان whisper-cli المدمج يشتغل`);
      } else if (info.isDirectory()) {
        problems.push(`${whisperCli.envName} بيشاور على مجلد مش ملف تنفيذي (${truncate(absolute, 80)}) — التفريغ الصوتي المحلي (ASR) هيقع وقت ما يشتغل`);
      } else if (whisperPlatform !== 'win32'
        && !(await access(absolute, constants.X_OK).then(() => true, () => false))) {
        problems.push(`${whisperCli.envName} بيشاور على ملف مش قابل للتنفيذ (${truncate(absolute, 80)}) — راجع صلاحية التنفيذ (chmod +x) أو صلّح المسار`);
      }
      checks.push(problems.length > 0
        ? check('whisper-cli', 'warn', problems.join('؛ '))
        : check('whisper-cli', 'ok',
          `التفريغ الصوتي المحلي (ASR) متظبط بـ${whisperCli.envName} على ملف تنفيذي صالح: ${truncate(absolute, 80)}`));
    }
  }

  // --- graceful shutdown drain timeout ----------------------------------------------
  // Must stay below the container stop grace period (stop_grace_period: 30s
  // in docker-compose.yml); above it the runtime SIGKILLs mid-drain and
  // in-flight requests are cut anyway. The value is not a secret, but an
  // invalid raw value is not echoed either — it just falls back to default.
  const shutdownRaw = env[SHUTDOWN_TIMEOUT_ENV]?.trim();
  if (!shutdownRaw) {
    checks.push(check('shutdown-timeout', 'info',
      `${SHUTDOWN_TIMEOUT_ENV} مش متظبط — مهلة الإغلاق التدريجي الافتراضية ${DEFAULT_SHUTDOWN_TIMEOUT_MS / 1000} ثانية (لازم تفضل أقل من مهلة إيقاف الحاوية stop_grace_period)`));
  } else {
    const shutdownValue = Number(shutdownRaw);
    if (!Number.isFinite(shutdownValue) || shutdownValue < 0) {
      checks.push(check('shutdown-timeout', 'warn',
        `${SHUTDOWN_TIMEOUT_ENV} قيمته فاسدة (لازم رقم مللي ثانية ≥ 0) — السيرفر هيتجاهلها ويستخدم الافتراضي ${DEFAULT_SHUTDOWN_TIMEOUT_MS / 1000} ثانية`));
    } else if (shutdownValue > 30_000) {
      checks.push(check('shutdown-timeout', 'warn',
        `${SHUTDOWN_TIMEOUT_ENV}=${Math.floor(shutdownValue)} أكبر من 30000 — الحاوية ممكن تتقتل (SIGKILL) قبل ما الإغلاق التدريجي يخلص لو stop_grace_period مش مرفوعة معاها${shutdownValue > MAX_SHUTDOWN_TIMEOUT_MS ? `؛ وكمان القيمة هتتقيّد عند ${MAX_SHUTDOWN_TIMEOUT_MS}` : ''}`));
    } else {
      checks.push(check('shutdown-timeout', 'ok',
        `مهلة الإغلاق التدريجي ${SHUTDOWN_TIMEOUT_ENV}=${Math.floor(shutdownValue)} مللي ثانية`));
    }
  }

  // --- auth throttling ---------------------------------------------------------------
  // Invalid values never crash or disable the throttle: the gate falls back
  // to defaults (parseAuthThrottleConfig). Warn so a typo is visible here
  // instead of silently running different limits than intended.
  const throttleRaw = [AUTH_MAX_FAILURES_ENV, AUTH_WINDOW_MS_ENV, AUTH_LOCKOUT_MS_ENV]
    .map((name) => ({ name, raw: env[name]?.trim() }));
  const throttleInvalid = throttleRaw.filter(({ raw }) => raw
    && (!Number.isFinite(Number(raw)) || Number(raw) <= 0));
  const throttle = parseAuthThrottleConfig(env as NodeJS.ProcessEnv);
  const editorIsHttps = (() => {
    try { return new URL(editorUrlRaw ?? '').protocol === 'https:'; } catch { return false; }
  })();
  const trustProxyState = resolveTrustProxyEnv(env as NodeJS.ProcessEnv).state;
  if (throttleInvalid.length > 0 || trustProxyState === 'invalid') {
    const invalidNames = [
      ...throttleInvalid.map(({ name }) => name),
      ...(trustProxyState === 'invalid' ? [TRUST_PROXY_ENV] : []),
    ];
    checks.push(check('auth-throttle', 'warn',
      `${invalidNames.join(' و')} قيمته فاسدة${throttleInvalid.length > 0 ? ' (أرقام الحماية لازم رقم موجب)' : ''}${trustProxyState === 'invalid' ? ` (${TRUST_PROXY_ENV} المقبول: 1/true/yes/on للتفعيل أو 0/false/no/off للإيقاف — القيمة الحالية بتتعامل كأنها مقفولة، وورا بروكسي عكسي كل الزوار هيتشاركوا سلة قفل واحدة ومهاجم ممكن يقفل صاحب الحساب بره)` : ''} — السيرفر هيتجاهلها ويستخدم الافتراضي: قفل بعد ${throttle.maxFailures} محاولات فاشلة في ${Math.round(throttle.windowMs / 1000)} ثانية، والقفل ${Math.round(throttle.lockoutMs / 1000)} ثانية`));
  } else if (throttle.trustProxy && !editorIsHttps) {
    checks.push(check('auth-throttle', 'warn',
      `${TRUST_PROXY_ENV} مفعّل بس OPENCHATCUT_EDITOR_URL مش https — وضع الثقة في البروكسي معمول للنشر ورا Coolify بـHTTPS؛ اتأكد إن بورت التطبيق مش مكشوف مباشرة وإلا X-Forwarded-For ممكن يتزوّر`));
  } else if (throttleRaw.some(({ raw }) => raw) || trustProxyState !== 'unset') {
    checks.push(check('auth-throttle', 'ok',
      `حماية تخمين كلمة السر: قفل الـIP بعد ${throttle.maxFailures} محاولات فاشلة في ${Math.round(throttle.windowMs / 1000)} ثانية، والقفل ${Math.round(throttle.lockoutMs / 1000)} ثانية${throttle.trustProxy ? `؛ ${TRUST_PROXY_ENV} مفعّل (IP العميل من X-Forwarded-For — لازم بورت التطبيق ما يكونش مكشوف إلا عبر البروكسي)` : trustProxyState === 'disabled' ? `؛ ${TRUST_PROXY_ENV} مقفول صراحة (IP العميل من عنوان الاتصال مباشرة)` : ''}`));
  } else {
    checks.push(check('auth-throttle', 'info',
      `حماية تخمين كلمة السر بالافتراضي: قفل الـIP بعد ${throttle.maxFailures} محاولات فاشلة في ${Math.round(throttle.windowMs / 1000)} ثانية، والقفل ${Math.round(throttle.lockoutMs / 1000)} ثانية (تتظبط بـ${AUTH_MAX_FAILURES_ENV} و${AUTH_WINDOW_MS_ENV} و${AUTH_LOCKOUT_MS_ENV})`));
  }

  // --- HTTP timeouts --------------------------------------------------------------
  // Invalid/clamped values never crash or unguard the server: the parser
  // falls back/clamps (resolveHttpTimeoutsEnv is the source of truth for
  // the effective values). Warn so a typo is visible here instead of
  // silently running different timeouts than intended.
  const timeoutResolution = resolveHttpTimeoutsEnv(env as NodeJS.ProcessEnv);
  const timeoutEntries = [
    timeoutResolution.headers, timeoutResolution.keepAlive, timeoutResolution.request,
  ];
  const describeTimeout = (entry: HttpTimeoutEnvResolution, label: string): string =>
    `${label} ${entry.effectiveMs === 0 ? '0 (من غير سقف)' : `${entry.effectiveMs} مللي ثانية`}`;
  const effectiveTimeouts = [
    describeTimeout(timeoutResolution.headers, 'الهيدرز'),
    describeTimeout(timeoutResolution.keepAlive, 'keep-alive'),
    describeTimeout(timeoutResolution.request, 'الطلب'),
  ].join('، ');
  const timeoutProblems = timeoutEntries.flatMap((entry) => {
    const problems: string[] = [];
    if (entry.state === 'invalid' || entry.fellBack) {
      problems.push(`${entry.envName} قيمته فاسدة (لازم رقم مللي ثانية ≥ ${MIN_HTTP_TIMEOUT_MS}${entry.envName.endsWith('REQUEST_TIMEOUT_MS') ? ' أو 0 لتعطيل السقف' : ''}) — هتتجاهل ويتستخدم الافتراضي ${entry.defaultMs === 0 ? '0 (من غير سقف)' : entry.defaultMs}`);
    }
    if (entry.state === 'clamped' || (entry.requestedMs !== undefined && entry.requestedMs > entry.maxMs)) {
      problems.push(`${entry.envName}=${entry.requestedMs} أكبر من الحد الأقصى — هيتقيّد عند ${entry.maxMs}`);
    }
    if (entry.state === 'adjusted') {
      problems.push(`مهلة الهيدرز الفعلية ${entry.adjustedFromMs} أطول من مهلة الطلب — هتتظبط نزولًا لـ${entry.effectiveMs} عشان الهيدرز تكتمل جوه نافذة الطلب`);
    }
    return problems;
  });
  if (timeoutProblems.length > 0) {
    checks.push(check('http-timeouts', 'warn',
      `${timeoutProblems.join('؛ ')}. المهلات الفعلية: ${effectiveTimeouts}`));
  } else if (timeoutEntries.some((entry) => entry.state !== 'unset')) {
    checks.push(check('http-timeouts', 'ok', `مهلات HTTP الفعلية: ${effectiveTimeouts}`));
  } else {
    checks.push(check('http-timeouts', 'info',
      `مهلات HTTP بالافتراضي: ${effectiveTimeouts} (تتظبط بـ${timeoutEntries.map((entry) => entry.envName).join(' و')})`));
  }

  // --- HTTP connection limit ---------------------------------------------------------
  // Same fallback contract as the timeouts. One env value overrides both
  // servers; unset/invalid keeps the per-server defaults (256 / 32).
  const mainConnections = resolveHttpMaxConnectionsEnv(
    env as NodeJS.ProcessEnv, DEFAULT_HTTP_MAX_CONNECTIONS,
  );
  const mobileConnections = resolveHttpMaxConnectionsEnv(
    env as NodeJS.ProcessEnv, DEFAULT_MOBILE_HTTP_MAX_CONNECTIONS,
  );
  const effectiveConnections =
    `السيرفر الأساسي ${mainConnections.effective} اتصال متزامن بالكتير، وسيرفر رفع الموبايل ${mobileConnections.effective}`;
  if (mainConnections.state === 'invalid') {
    checks.push(check('http-max-connections', 'warn',
      `${HTTP_MAX_CONNECTIONS_ENV} قيمته فاسدة (لازم رقم ≥ ${MIN_HTTP_MAX_CONNECTIONS} — السقف ما يتعطلش من البيئة) — هتتجاهل ويرجع الافتراضي: ${effectiveConnections}`));
  } else if (mainConnections.state === 'clamped') {
    checks.push(check('http-max-connections', 'warn',
      `${HTTP_MAX_CONNECTIONS_ENV}=${mainConnections.requested} أكبر من الحد الأقصى — هيتقيّد عند ${MAX_HTTP_MAX_CONNECTIONS}: ${effectiveConnections}`));
  } else if (mainConnections.state === 'valid') {
    checks.push(check('http-max-connections', 'ok',
      `سقف الاتصالات المتزامنة الفعلي: ${effectiveConnections}`));
  } else {
    checks.push(check('http-max-connections', 'info',
      `سقف الاتصالات المتزامنة بالافتراضي: ${effectiveConnections} (يتظبط بـ${HTTP_MAX_CONNECTIONS_ENV} ويسري على السيرفرين)`));
  }

  // --- configured agent-CLI paths ---------------------------------------------------
  // A mistyped OPENCHATCUT_*_PATH is silently ignored at runtime: the
  // installation resolvers fall through to PATH/common/bundled candidates,
  // so a different binary than intended may run with no warning. The
  // resolver reuses their exact configured-candidate logic; values are
  // paths, not secrets, so a mistyped one is echoed truncated.
  const agentCliPaths = await resolveAgentCliPathsEnv(env, { cwd });
  const agentCliInvalid = agentCliPaths.filter((entry) => entry.state === 'invalid');
  const agentCliValid = agentCliPaths.filter((entry) => entry.state === 'valid');
  if (agentCliInvalid.length > 0) {
    const problems = agentCliInvalid.map((entry) =>
      `${entry.envName}=${truncate(entry.requested ?? '', 80)} مش ملف تنفيذي موجود — هيتتجاهل بصمت وقت التشغيل ويقع للكشف التلقائي أو بديل تاني غير المقصود؛ صلّح المسار أو شيل المتغير`);
    if (agentCliValid.length > 0) {
      problems.push(`المسارات الصالحة: ${agentCliValid
        .map((entry) => `${entry.envName} ← ${entry.resolvedPath}`).join('؛ ')}`);
    }
    checks.push(check('agent-cli-paths', 'warn', problems.join('؛ ')));
  } else if (agentCliValid.length > 0) {
    const unsetCount = agentCliPaths.length - agentCliValid.length;
    checks.push(check('agent-cli-paths', 'ok',
      `مسارات وكلاء CLI المتظبطة صالحة: ${agentCliValid
        .map((entry) => `${entry.envName} ← ${entry.resolvedPath}`).join('؛ ')}${unsetCount > 0 ? '؛ والباقي بالكشف التلقائي' : ''}`));
  } else {
    checks.push(check('agent-cli-paths', 'info',
      `مسارات وكلاء CLI مش متظبطة — الكشف التلقائي عن ${agentCliPaths.map((entry) => entry.label).join(' و')} شغال (تتظبط بـ${agentCliPaths.map((entry) => entry.envName).join(' و')})`));
  }

  // --- frame-grid label font ------------------------------------------------------
  // A mistyped OPENCHATCUT_FONT_FILE is silently ignored at runtime, and
  // with no system candidate either (the Docker image ships Noto only,
  // which the resolver now knows) drawtext labels depend on the fontconfig
  // default and may not render. Unset + system font is info, like the
  // other auto-detection checks; only a configured-but-wrong path or no
  // font at all warns. The path is not a secret, echoed truncated.
  const fontFile = resolveFontFileEnv(env, {
    systemCandidates: options.fontSystemCandidates,
  });
  if (fontFile.state === 'invalid') {
    checks.push(check('font-file', 'warn',
      `${FONT_FILE_ENV}=${truncate(fontFile.requested ?? '', 80)} مش ملف خط موجود — هيتتجاهل بصمت وقت التشغيل، والفعّال ${fontFile.effective ? `هو خط النظام ${fontFile.effective}` : 'مفيش خط خالص (تسميات frame-grid هتعتمد على fontconfig/PIL وقد لا تظهر)'}؛ صلّح المسار أو شيل المتغير`));
  } else if (fontFile.state === 'valid') {
    checks.push(check('font-file', 'ok',
      `خط تسميات frame-grid متظبط بـ${FONT_FILE_ENV} وصالح: ${fontFile.effective}`));
  } else if (fontFile.effective) {
    checks.push(check('font-file', 'info',
      `${FONT_FILE_ENV} مش متظبط — تسميات frame-grid هتستخدم خط النظام ${fontFile.effective} (يتظبط بـ${FONT_FILE_ENV} لو عايز خط بعينه)`));
  } else {
    checks.push(check('font-file', 'warn',
      `مفيش أي خط تسميات متاح لـframe-grid (${FONT_FILE_ENV} مش متظبط ومفيش خط نظام من المرشحين المعروفين) — التسميات هتعتمد على fontconfig الافتراضي في drawtext أو خط PIL الافتراضي وقد لا تظهر؛ ظبط ${FONT_FILE_ENV} على مسار ملف خط موجود`));
  }

  // --- outbound proxy ---------------------------------------------------------------
  // A blank HTTPS_PROXY (empty Coolify form field) used to shadow a valid
  // HTTP_PROXY, and an unusable value (typo, socks5://…) silently meant
  // direct mode. Same resolver as the runtime (proxy-env.ts); the value may
  // carry credentials, so only the redacted origin is ever printed. The
  // keystore PROXY_URL from the settings UI wins at runtime and is not
  // visible to this env-only check — the messages say so. But PROXY_URL
  // set in the environment itself is seeded into the keystore and wins
  // over the standard variables, so it IS classified here: a valid one
  // is the effective proxy (this check used to report direct mode), an
  // unusable one is silently skipped at runtime for the fallback below.
  {
    const proxy = resolveProxyEnv(env);
    const proxyUrl = resolveProxyUrlEnv(env);
    const problems: string[] = [];
    if (proxyUrl.state === 'blank') {
      problems.push('PROXY_URL متظبط بقيمة فاضية — هيتتجاهل كأنه مش موجود؛ شيل المتغير لو مش مقصود');
    }
    if (proxyUrl.state === 'invalid') {
      problems.push('PROXY_URL قيمته مش رابط بروكسي http/https صالح — هيتتجاهل وقت التشغيل (روابط socks5 مش مدعومة) ويقع للبديل اللي تحت');
    }
    if (proxy.blankNames.length > 0) {
      problems.push(`${proxy.blankNames.join(' و')} متظبط بقيمة فاضية — هيتتجاهل كأنه مش موجود؛ شيل المتغير لو مش مقصود`);
    }
    if (proxy.invalidNames.length > 0) {
      problems.push(`${proxy.invalidNames.join(' و')} قيمته مش رابط بروكسي http/https صالح — هيتتجاهل (روابط socks5 مش مدعومة)`);
    }
    if (proxyUrl.state === 'valid') {
      const shadowed = proxy.state === 'configured'
        ? ` وبيكسب على ${proxy.envName} المتظبط في البيئة` : '';
      const effective = `البروكسي الصادر الفعّال من PROXY_URL في البيئة: ${proxyUrl.redacted}${shadowed} (قيمة PROXY_URL من واجهة الإعدادات لو اتحفظت بعد كده بتكسب عليه والفحص ده مش بيشوفها)`;
      checks.push(problems.length > 0
        ? check('outbound-proxy', 'warn', `${problems.join('؛ ')}. ${effective}`)
        : check('outbound-proxy', 'ok', effective));
    } else if (proxy.state === 'configured') {
      const effective = `البروكسي الصادر الفعّال من ${proxy.envName}: ${proxy.redacted} (قيمة PROXY_URL من واجهة الإعدادات لو متظبطة بتكسب عليه والفحص ده مش بيشوفها)`;
      checks.push(problems.length > 0
        ? check('outbound-proxy', 'warn', `${problems.join('؛ ')}. ${effective}`)
        : check('outbound-proxy', 'ok', effective));
    } else if (problems.length > 0) {
      checks.push(check('outbound-proxy', 'warn',
        `${problems.join('؛ ')} — مفيش بروكسي صادر فعّال من البيئة والاتصالات هتمشي مباشرة (قيمة PROXY_URL من واجهة الإعدادات لو متظبطة الفحص ده مش بيشوفها)`));
    } else {
      checks.push(check('outbound-proxy', 'info',
        `مفيش بروكسي صادر متظبط في البيئة (${PROXY_ENV_NAMES.join(' و')}) — الاتصالات الخارجية هتمشي مباشرة (قيمة PROXY_URL من واجهة الإعدادات لو متظبطة الفحص ده مش بيشوفها)`));
    }
  }

  // --- boolean settings toggles ------------------------------------------------------
  // The settings UI writes '1'/'0' and every reader compares against those
  // spellings, so a hand-written env value like R2_ENABLED=false used to be
  // silently ignored (cloud sync stayed ON) and ANTIGRAVITY_RISK_ACK=true
  // never acknowledged anything. The keystore now canonicalizes recognized
  // spellings (1/true/yes/on, 0/false/no/off) at seed/save time; a value
  // outside that set keeps the toggle's default, so warn here instead of
  // letting it pass as configured. Toggle values are not secrets (all are
  // NON_SECRET_NAMES), so an invalid one is echoed truncated. Values saved
  // from the settings UI live in the keystore file and are not seen here —
  // the UI only ever writes '1'/'0'.
  {
    const entries = TOGGLE_SETTINGS.map((toggle) => ({
      toggle,
      parsed: parseToggleSetting(env[toggle.name]),
      enabled: toggleSettingEnabled(toggle, env[toggle.name]),
    }));
    const invalid = entries.filter((entry) => entry.parsed.state === 'invalid');
    const configured = entries.filter((entry) => entry.parsed.state === 'on' || entry.parsed.state === 'off');
    if (invalid.length > 0) {
      checks.push(check('settings-toggles', 'warn',
        invalid.map((entry) => `${entry.toggle.name}=${truncate(entry.parsed.state === 'invalid' ? entry.parsed.raw : '', 40)} قيمة مش مفهومة — هتتجاهل و${entry.toggle.label} هتفضل ${entry.enabled ? 'مفعّلة' : 'مقفولة'} بالافتراضي؛ استخدم 1/true/yes/on للتفعيل أو 0/false/no/off للإقفال`).join('؛ ')));
    } else if (configured.length > 0) {
      checks.push(check('settings-toggles', 'ok',
        `مفاتيح الإعدادات من البيئة: ${configured.map((entry) => `${entry.toggle.name} ${entry.enabled ? 'مفعّلة' : 'مقفولة'}`).join('، ')} (القيم المتظبطة من واجهة الإعدادات الفحص مش بيشوفها)`));
    } else {
      checks.push(check('settings-toggles', 'info',
        `مفاتيح الإعدادات (${TOGGLE_SETTINGS.map((toggle) => toggle.name).join('، ')}) مش متظبطة في البيئة — الافتراضي شغال: مزامنة R2 ورفعها المباشر وتمييز المتحدثين مفعّلين، وإقرارات المخاطر مقفولة (القيم المتظبطة من واجهة الإعدادات الفحص مش بيشوفها)`));
    }
  }

  // --- enum provider settings --------------------------------------------------------
  // LLM_PROVIDER and the PREFERRED_* routing picks are seeded from env
  // into the keystore, but nothing validated them: LLM_PROVIDER=chatgpt
  // passed this check clean, then requireLlmProvider threw 'Unsupported
  // LLM provider' at request time (other readers silently fell back to
  // anthropic), and an unknown PREFERRED_*_VENDOR was silently ignored by
  // routing. Report only — no runtime behaviour change. Values are not
  // secrets (all NON_SECRET_NAMES), so an invalid one is echoed truncated.
  // Values saved from the settings UI live in the keystore file and are
  // not seen here — the UI only writes '' or exact valid values.
  {
    const entries = PROVIDER_SETTINGS.map((setting) => ({
      setting,
      parsed: parseProviderSetting(setting, env[setting.name]),
    }));
    const invalid = entries.filter((entry) => entry.parsed.state === 'invalid');
    const configured = entries.filter((entry) => entry.parsed.state === 'valid');
    if (invalid.length > 0) {
      checks.push(check('provider-settings', 'warn',
        invalid.map((entry) => `${entry.setting.name}=${truncate(entry.parsed.state === 'invalid' ? entry.parsed.raw : '', 40)} قيمة مش معروفة لـ${entry.setting.label} — ${entry.setting.invalidEffect}؛ القيم الصح: ${entry.setting.validValues.join('/')}`).join('؛ ')));
    } else if (configured.length > 0) {
      checks.push(check('provider-settings', 'ok',
        `إعدادات المزودين من البيئة: ${configured.map((entry) => `${entry.setting.name}=${entry.parsed.state === 'valid' ? entry.parsed.value : ''}`).join('، ')} (القيم المتظبطة من واجهة الإعدادات الفحص مش بيشوفها)`));
    } else {
      checks.push(check('provider-settings', 'info',
        `إعدادات المزودين (${PROVIDER_SETTINGS.map((setting) => setting.name).join('، ')}) مش متظبطة في البيئة — الافتراضي شغال: نموذج المحادثة anthropic، ومفيش مزود مفضّل للصور/الصوت/الفيديو/الموسيقى (الوكيل هيسأل أو يختار)، والتفريغ تلقائي (AssemblyAI بمفتاحه أو المحلي) (القيم المتظبطة من واجهة الإعدادات الفحص مش بيشوفها)`));
    }
  }

  // --- provider base URLs ------------------------------------------------------------
  // *_BASE_URL / ATLASCLOUD_API_BASE are seeded from env into the keystore
  // unvalidated: a scheme-less or typo'd-scheme value passed this check
  // clean, then provider requests failed at use time. Report only — no
  // runtime behaviour change. Values are never echoed: not all of these
  // names are NON_SECRET_NAMES, and an invalid value may embed credentials.
  // http is fine (Ollama/LMStudio are http://localhost by design). Values
  // saved from the settings UI live in the keystore file, unseen here.
  {
    const entries = PROVIDER_BASE_URL_NAMES.map((name) => ({
      name,
      parsed: parseProviderBaseUrl(env[name]),
    }));
    const invalid = entries.filter((entry) => entry.parsed.state === 'invalid');
    const configured = entries.filter((entry) => entry.parsed.state === 'valid');
    if (invalid.length > 0) {
      checks.push(check('provider-base-urls', 'warn',
        `${invalid.map((entry) => `${entry.name} ${entry.parsed.state === 'invalid' ? PROVIDER_BASE_URL_REASON_LABELS[entry.parsed.reason] : ''}`).join('؛ ')} — طلبات المزود ده هتفشل وقت الاستخدام أو تروح لمكان غلط؛ ظبطها URL مطلق بـhttps:// (أو http:// للمحلي زي Ollama) من غير بيانات دخول مضمّنة، أو سيبها فاضية للافتراضي المدمج (القيم المتظبطة من واجهة الإعدادات الفحص مش بيشوفها)`));
    } else if (configured.length > 0) {
      checks.push(check('provider-base-urls', 'ok',
        `عناوين المزودين الأساسية من البيئة سليمة (${configured.length}): ${configured.map((entry) => entry.name).join('، ')} (القيم المتظبطة من واجهة الإعدادات الفحص مش بيشوفها)`));
    } else {
      checks.push(check('provider-base-urls', 'info',
        `عناوين المزودين الأساسية (${PROVIDER_BASE_URL_NAMES.length} متغير *_BASE_URL وATLASCLOUD_API_BASE) مش متظبطة في البيئة — الافتراضيات المدمجة شغالة لكل مزود (القيم المتظبطة من واجهة الإعدادات الفحص مش بيشوفها)`));
    }
  }

  // --- agent import roots ----------------------------------------------------------
  // AGENT_IMPORT_ROOTS seeded from env gates every browser-session
  // local-media/import route, but nothing validated its entries: a typo'd
  // or relative root passed this check clean, then canonicalRoots dropped
  // it at use time and every import was refused; a '/' entry quietly
  // exposed the whole filesystem to any authenticated session. Report
  // only — paths are not secrets, echoed truncated. A value saved from
  // the settings UI overrides the env seed and is not seen here.
  {
    const roots = resolveAgentImportRootsEnv(env);
    if (roots.state === 'unset') {
      checks.push(check('agent-import-roots', 'info',
        `${AGENT_IMPORT_ROOTS_ENV} مش متظبط في البيئة — مسارات الوسائط المحلية والاستيراد من جلسة المتصفح هتترفض لحد ما تتظبط قائمة مجلدات مسموحة (في البيئة هنا أو من واجهة الإعدادات، والفحص مش بيشوف قيمة الواجهة)`));
    } else if (roots.state === 'blank') {
      checks.push(check('agent-import-roots', 'warn',
        `${AGENT_IMPORT_ROOTS_ENV} متظبط بقيمة فاضية — هيتتجاهل كأنه مش موجود ومسارات الوسائط المحلية من جلسة المتصفح هتترفض؛ ظبطه على مجلدات مطلقة مفصولة بفواصل أو شيل المتغير`));
    } else {
      const problems: string[] = [];
      let usable = 0;
      for (const entry of roots.entries) {
        const shown = truncate(entry, 80);
        const shape = agentImportRootShape(entry);
        if (shape === 'relative') {
          problems.push(`${shown} مسار نسبي — هيتحل على مجلد تشغيل السيرفر (${cwd}) مش على مكان مقصود؛ خليه مطلق`);
          continue;
        }
        if (shape === 'filesystem-root') {
          problems.push(`${shown} جذر نظام الملفات كله — أي جلسة مسجّلة هتقدر تقرأ أي ملف على الجهاز عبر الوسائط المحلية؛ ضيّقه لمجلد مواد بعينه`);
          usable += 1;
          continue;
        }
        try {
          const info = await stat(entry);
          if (!info.isDirectory()) {
            problems.push(`${shown} مش مجلد — هيتتجاهل وقت الاستيراد`);
            continue;
          }
          await access(entry, constants.R_OK | constants.X_OK);
          usable += 1;
        } catch {
          problems.push(`${shown} مش موجود أو مش قابل للقراءة — هيتتجاهل وقت الاستيراد وكل مسار تحته هيترفض`);
        }
      }
      if (roots.duplicates.length > 0) {
        problems.push(`مكرر: ${roots.duplicates.map((entry) => truncate(entry, 80)).join('، ')}`);
      }
      if (problems.length > 0) {
        checks.push(check('agent-import-roots', 'warn',
          `${AGENT_IMPORT_ROOTS_ENV}: ${problems.join('؛ ')} (المجلدات الصالحة فعليًا ${usable} من ${roots.entries.length}؛ القيمة المتظبطة من واجهة الإعدادات الفحص مش بيشوفها)`));
      } else {
        checks.push(check('agent-import-roots', 'ok',
          `مجلدات الاستيراد المحلي المسموحة من البيئة (${roots.entries.length}): ${roots.entries.map((entry) => truncate(entry, 80)).join('، ')} (القيمة المتظبطة من واجهة الإعدادات الفحص مش بيشوفها)`));
      }
    }
  }

  // --- MCP token (presence only, never the value) ----------------------------------
  checks.push(env.OPENCHATCUT_MCP_TOKEN?.trim()
    ? check('mcp-token', 'info', 'OPENCHATCUT_MCP_TOKEN متظبط — توكن MCP مثبّت وهيعيش مع إعادة النشر')
    : check('mcp-token', 'info', 'OPENCHATCUT_MCP_TOKEN مش متظبط — التوكن هيتولّد ويتحفظ محليًا (ظبطه لو عايز تثبّته عبر إعادات النشر)'));

  const summary = { ok: 0, warn: 0, error: 0, info: 0, total: checks.length };
  for (const entry of checks) summary[entry.status] += 1;
  return { checks, summary };
}
