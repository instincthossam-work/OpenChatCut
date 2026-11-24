// Image generation through the locally installed Google Antigravity CLI (agy),
// billed to the user's Google AI Pro subscription instead of an API key.
// agy runs in print mode inside an empty scratch dir; the prompt asks its
// built-in `image-generator` subagent to call `generate_image` exactly once.
// The resulting JPEG is read straight from agy's brain dir
// (~/.gemini/antigravity-cli/brain/<conversation_id>/<ImageName>_<epoch>.jpg),
// so nothing depends on the sandboxed agent copying files itself.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { basename, extname, join, relative, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { assertRunBackendRiskAcknowledged } from '../agent-runs/subscription-run-policy.ts';
import { readAntigravityAuth } from '../antigravity/client.ts';
import { antigravityCommand, type AntigravityCommand } from '../antigravity/command.ts';
import { agyImageStatusCached, registerAgyImageStatusRefresher, setAgyImageStatus } from '../antigravity/image-status.ts';
import { inspectAntigravityInstallation, MINIMUM_ANTIGRAVITY_VERSION } from '../antigravity/installation.ts';
import { childEnvironment, killProcessTree } from '../antigravity/child-env.ts';
import { withIsolatedAgy } from '../antigravity/mcp-lease.ts';

export const AGY_ASPECT_RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9'] as const;
export type AgyAspectRatio = typeof AGY_ASPECT_RATIOS[number];
export const AGY_MAX_IMAGES = 4;
export const AGY_MAX_REFERENCES = 4;
export const AGY_MAX_PROMPT_CHARS = 4000;
/** One agy turn (agent + subagent + image model) measured at 51–91 s; leave generous headroom. */
export const AGY_RUN_TIMEOUT_MS = 240_000;
const KILL_GRACE_MS = 15_000;
const EXPECTED_RUN_MS = 75_000;
const AUTH_RECHECK_MS = 10 * 60_000;
const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

export type AgyImageErrorCode =
  | 'risk_not_acknowledged' | 'cli_missing' | 'cli_unsupported' | 'not_logged_in'
  | 'no_image' | 'timeout' | 'cancelled' | 'cli_failed';

export class AgyImageError extends Error {
  readonly code: AgyImageErrorCode;
  readonly retryable: boolean;
  constructor(code: AgyImageErrorCode, message: string) {
    super(message);
    this.name = 'AgyImageError';
    this.code = code;
    this.retryable = code === 'no_image' || code === 'timeout' || code === 'cli_failed';
  }
}

export interface AgyImageRequest {
  prompt: string;
  aspectRatio: AgyAspectRatio;
  /** Absolute disk paths of reference images (edit / image-to-image). */
  referenceFiles: string[];
  count: number;
}

export interface AgyImageResult {
  b64_json: string;
  width?: number;
  height?: number;
  /** Diagnostic only. */
  conversationId: string;
  elapsedMs: number;
}

export interface AgyImageProgress { progress: number; phase: string }

export interface AgyImageOptions {
  signal?: AbortSignal;
  onProgress?: (progress: AgyImageProgress) => void;
  /** Test seams; production uses the real installation, auth probe and brain dir. */
  resolveCli?: () => Promise<string | null>;
  checkAuth?: (agyPath: string) => Promise<boolean>;
  command?: (agyPath: string, args: readonly string[]) => AntigravityCommand;
  brainDir?: string;
  runTimeoutMs?: number;
}

export function agyBrainDir(): string {
  return join(homedir(), '.gemini', 'antigravity-cli', 'brain');
}

export function isAgyAspectRatio(value: string): value is AgyAspectRatio {
  return (AGY_ASPECT_RATIOS as readonly string[]).includes(value);
}

/** Width/height from a JPEG (SOFn marker) or PNG (IHDR) header; undefined when unparseable. */
export function imageDimensions(bytes: Buffer): { width: number; height: number } | undefined {
  if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return undefined;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) { offset += 1; continue; }
    const marker = bytes[offset + 1]!;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
    const length = bytes.readUInt16BE(offset + 2);
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    offset += 2 + length;
  }
  return undefined;
}

// ── prompt + args ───────────────────────────────────────────────────────────

export function agyImagePrompt(input: {
  prompt: string; aspectRatio: AgyAspectRatio; imageName: string; imagePaths: string[]; strict: boolean;
}): string {
  const lines = [
    'You are a headless image-generation step inside the OpenChatCut video editor. Produce exactly ONE image and nothing else.',
    ...(input.strict
      ? ['IMPORTANT: a previous attempt ended without generating an image. Your first and only action must be the invoke_subagent call below.']
      : []),
    '1. Call invoke_subagent exactly once with TypeName "image-generator". Instruct the subagent to call generate_image exactly once with these exact arguments:',
    `   ImageName: ${JSON.stringify(input.imageName)}`,
    `   AspectRatio: ${JSON.stringify(input.aspectRatio)}`,
    ...(input.imagePaths.length
      ? [`   ImagePaths: ${JSON.stringify(input.imagePaths)}`,
        '   (the Prompt describes how to edit or combine these images; keep their composition unless the Prompt says otherwise)']
      : []),
    `   Prompt: ${JSON.stringify(input.prompt)}`,
    '   Render any text quoted in the Prompt exactly as written, including Arabic or other right-to-left scripts.',
    '2. Wait for the subagent to report the saved image path.',
    '3. Do not run shell commands. Do not copy, convert, move or rename files. Do not call any other tool.',
    '4. Reply with a single line of JSON only: {"path":"<absolute path of the generated image>"}',
  ];
  return lines.join('\n');
}

export function agyImageArgs(prompt: string, runTimeoutMs: number): string[] {
  return [
    '--print', prompt,
    '--output-format', 'stream-json',
    // Headless: no permission prompts, agy's own terminal stays sandboxed, no
    // slash/skill expansion of the user's text, and agy enforces its own limit.
    '--sandbox',
    '--dangerously-skip-permissions',
    '--disable-slash-commands',
    '--print-timeout', `${Math.ceil(runTimeoutMs / 1000)}s`,
  ];
}

// ── stream parsing ──────────────────────────────────────────────────────────

export interface AgyRunTranscript {
  conversationId: string | null;
  subagentIds: string[];
  invokedImageSubagent: boolean;
  resultStatus: string | null;
  response: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

/** Fold one stream-json line (agy 1.4 `{"event": ...}` shape) into the transcript. */
export function applyAgyStreamLine(transcript: AgyRunTranscript, line: Record<string, unknown>): void {
  const event = line.event ?? line.type;
  if (typeof line.conversation_id === 'string' && !transcript.conversationId) transcript.conversationId = line.conversation_id;
  if (event === 'step_update') {
    const step = asRecord(line.step_update);
    const subagents = asRecord(step?.subagent_info)?.subagents;
    if (Array.isArray(subagents)) {
      for (const entry of subagents) {
        const subagent = asRecord(entry);
        if (typeof subagent?.conversation_id === 'string' && !transcript.subagentIds.includes(subagent.conversation_id)) {
          transcript.subagentIds.push(subagent.conversation_id);
        }
        if (subagent?.type_name === 'image-generator') transcript.invokedImageSubagent = true;
      }
    }
    if (step?.tool_name === 'generate_image') transcript.invokedImageSubagent = true;
  } else if (event === 'result') {
    const result = asRecord(line.result) ?? line;
    transcript.resultStatus = typeof result.status === 'string' ? result.status : (typeof result.subtype === 'string' ? result.subtype : 'unknown');
    if (typeof result.response === 'string') transcript.response = result.response;
    else if (typeof result.result === 'string') transcript.response = result.result;
    if (typeof result.conversation_id === 'string' && !transcript.conversationId) transcript.conversationId = result.conversation_id;
  } else if (event === 'error') {
    transcript.resultStatus = 'ERROR';
    const message = typeof line.message === 'string' ? line.message : asRecord(line.error)?.message;
    if (typeof message === 'string') transcript.response = message;
  }
}

// ── artifact pickup ─────────────────────────────────────────────────────────

interface Artifact { file: string; mtimeMs: number }

async function imageFilesIn(dir: string, since: number): Promise<Artifact[]> {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const found: Artifact[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !IMAGE_EXTENSIONS.has(extname(entry.name).toLowerCase())) continue;
    const file = join(dir, entry.name);
    const info = await stat(file).catch(() => null);
    if (info && info.mtimeMs >= since) found.push({ file, mtimeMs: info.mtimeMs });
  }
  return found;
}

function isInside(parent: string, child: string): boolean {
  const rel = relative(resolve(parent), resolve(child));
  return rel !== '' && !rel.startsWith('..') && !/^[a-zA-Z]:/.test(rel);
}

/** Paths the agent reported (`{"path": ...}` or a bare absolute image path), most specific first. */
export function reportedImagePaths(response: string): string[] {
  const paths: string[] = [];
  for (const match of response.matchAll(/\{[^{}]*"path"\s*:\s*"((?:[^"\\]|\\.)*)"[^{}]*\}/g)) {
    try { paths.push(JSON.parse(`"${match[1]}"`) as string); } catch { /* ignore malformed */ }
  }
  for (const match of response.matchAll(/(?:[a-zA-Z]:\\|\/)[^\s"'`<>|*?]+\.(?:jpe?g|png|webp)/gi)) paths.push(match[0]);
  return [...new Set(paths)];
}

export async function findAgyArtifact(input: {
  brainDir: string; scratchDir: string; transcript: AgyRunTranscript; imageName: string; since: number;
}): Promise<string | null> {
  const ids = [input.transcript.conversationId, ...input.transcript.subagentIds].filter((id): id is string => Boolean(id));
  const dirs = ids.flatMap((id) => [join(input.brainDir, id), join(input.brainDir, id, '.tempmediaStorage')]);
  const candidates = (await Promise.all(dirs.map((dir) => imageFilesIn(dir, input.since)))).flat();
  const named = candidates.filter((artifact) => basename(artifact.file).startsWith(input.imageName));
  const pick = (named.length ? named : candidates).sort((a, b) => b.mtimeMs - a.mtimeMs)[0];
  if (pick) return pick.file;
  for (const reported of reportedImagePaths(input.transcript.response)) {
    if (!isInside(input.brainDir, reported) && !isInside(input.scratchDir, reported)) continue;
    const info = await stat(reported).catch(() => null);
    if (info?.isFile() && IMAGE_EXTENSIONS.has(extname(reported).toLowerCase())) return reported;
  }
  return null;
}

async function removeArtifacts(file: string, imageName: string): Promise<void> {
  const dir = resolve(file, '..');
  const siblings = await readdir(dir).catch(() => [] as string[]);
  const doomed = new Set([file, ...siblings.filter((name) => name.startsWith(imageName)).map((name) => join(dir, name))]);
  await Promise.all([...doomed].map((path) => rm(path, { force: true }).catch(() => undefined)));
}

// ── process ─────────────────────────────────────────────────────────────────

const AUTH_FAILURE = /not (?:logged|signed) in|log ?in|sign ?in|unauthenticated|unauthori[sz]ed|credential|oauth|authenticat/i;
const QUOTA_FAILURE = /quota|rate.?limit|resource.?exhausted|\b429\b/i;

async function runAgyOnce(agyPath: string, args: string[], cwd: string, options: AgyImageOptions, timeoutMs: number) {
  const transcript: AgyRunTranscript = { conversationId: null, subagentIds: [], invokedImageSubagent: false, resultStatus: null, response: '' };
  const command = (options.command ?? antigravityCommand)(agyPath, args);
  const child = spawn(command.executable, [...command.args], {
    cwd, env: childEnvironment(), windowsHide: true,
    windowsVerbatimArguments: command.windowsVerbatimArguments, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderrTail = '';
  let killedFor: 'timeout' | 'cancelled' | null = null;
  // Tree kill: agy's image-generator subagent must not outlive a cancel/timeout.
  const kill = (reason: 'timeout' | 'cancelled') => { killedFor ??= reason; killProcessTree(child); };
  const timer = setTimeout(() => kill('timeout'), timeoutMs + Math.min(KILL_GRACE_MS, timeoutMs));
  const onAbort = () => kill('cancelled');
  options.signal?.addEventListener('abort', onAbort, { once: true });
  const exited = new Promise<{ code: number | null; spawnError?: NodeJS.ErrnoException }>((settle) => {
    child.once('error', (error: NodeJS.ErrnoException) => settle({ code: null, spawnError: error }));
    child.once('close', (code) => settle({ code }));
  });
  child.stderr.on('data', (chunk: Buffer) => { stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4000); });
  try {
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    for await (const raw of lines) {
      const text = raw.trim();
      if (!text.startsWith('{')) continue;
      let parsed: unknown;
      try { parsed = JSON.parse(text); } catch { continue; }
      const record = asRecord(parsed);
      if (record) applyAgyStreamLine(transcript, record);
    }
    const { code, spawnError } = await exited;
    if (spawnError) {
      throw new AgyImageError(spawnError.code === 'ENOENT' ? 'cli_missing' : 'cli_failed', `Antigravity CLI could not start: ${spawnError.message}`);
    }
    if (killedFor === 'cancelled') throw new AgyImageError('cancelled', 'Image generation was cancelled.');
    if (killedFor === 'timeout') {
      throw new AgyImageError('timeout', `Antigravity did not finish the image within ${Math.round(timeoutMs / 1000)} seconds. Try again later.`);
    }
    return { transcript, exitCode: code, stderr: stderrTail.trim() };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onAbort);
    killProcessTree(child);
  }
}

async function defaultResolveCli(): Promise<string | null> {
  const installation = await inspectAntigravityInstallation();
  if (installation.installed && !installation.supported) {
    throw new AgyImageError('cli_unsupported', `Google Antigravity CLI ${MINIMUM_ANTIGRAVITY_VERSION} or newer is required. Update agy and try again.`);
  }
  return installation.path;
}

const CLI_MISSING_MESSAGE = 'Antigravity CLI (agy) is not installed. Install it, sign in with your Google AI Pro account, then try again.';
const NOT_LOGGED_IN_MESSAGE = 'Antigravity CLI is not logged in. Run `agy` in a terminal and sign in with your Google account, then try again.';

registerAgyImageStatusRefresher(async ({ refresh }) => {
  const installation = await inspectAntigravityInstallation();
  if (!installation.path || !installation.supported) {
    return { installed: false, loggedIn: false, version: installation.version, error: installation.installed ? 'unsupported version' : 'not installed' };
  }
  // Shared with /api/antigravity/status: one cached, rate-limited `agy models` probe.
  const account = await readAntigravityAuth(installation.path, { refresh });
  return { installed: true, loggedIn: account.loggedIn, version: installation.version };
});

let queue: Promise<unknown> = Promise.resolve();
/** agy image runs are expensive (~1 min, ~100k tokens): serialize them process-wide. */
function withAgySlot<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.catch(() => undefined).then(work);
  queue = next.catch(() => undefined);
  return next;
}

async function generateOne(
  agyPath: string, input: AgyImageRequest, referencePaths: string[], scratchDir: string,
  options: AgyImageOptions, report: (fraction: number, phase?: string) => void,
): Promise<AgyImageResult> {
  const brainDir = options.brainDir ?? agyBrainDir();
  const timeoutMs = options.runTimeoutMs ?? AGY_RUN_TIMEOUT_MS;
  const started = Date.now();
  for (const strict of [false, true]) {
    if (options.signal?.aborted) throw new AgyImageError('cancelled', 'Image generation was cancelled.');
    const imageName = `occ_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
    const since = Date.now() - 2000;
    report(0, strict ? 'retrying' : 'generating');
    const prompt = agyImagePrompt({ prompt: input.prompt, aspectRatio: input.aspectRatio, imageName, imagePaths: referencePaths, strict });
    // agy's MCP config is global: never run an image prompt while a chat turn
    // has the editor MCP (and its token) registered (see mcp-lease.ts).
    const run = await withIsolatedAgy(
      () => runAgyOnce(agyPath, agyImageArgs(prompt, timeoutMs), scratchDir, options, timeoutMs),
      options.signal,
    ).catch((error: unknown) => {
      if (options.signal?.aborted && !(error instanceof AgyImageError)) {
        throw new AgyImageError('cancelled', 'Image generation was cancelled.');
      }
      throw error;
    });
    const artifact = await findAgyArtifact({ brainDir, scratchDir, transcript: run.transcript, imageName, since });
    if (artifact) {
      const bytes = await readFile(artifact);
      await removeArtifacts(artifact, imageName);
      if (!bytes.length) throw new AgyImageError('no_image', 'Antigravity produced an empty image file.');
      return {
        b64_json: bytes.toString('base64'), ...imageDimensions(bytes),
        conversationId: run.transcript.conversationId ?? '', elapsedMs: Date.now() - started,
      };
    }
    if (!run.transcript.conversationId) {
      const detail = run.stderr || run.transcript.response || `exit code ${run.exitCode ?? 'unknown'}`;
      if (AUTH_FAILURE.test(detail)) throw new AgyImageError('not_logged_in', `${NOT_LOGGED_IN_MESSAGE} (${detail.slice(0, 300)})`);
      throw new AgyImageError('cli_failed', `Antigravity CLI failed before starting a conversation: ${detail.slice(0, 500)}`);
    }
    if (run.transcript.resultStatus && run.transcript.resultStatus !== 'SUCCESS') {
      const detail = run.transcript.response || run.stderr;
      if (AUTH_FAILURE.test(detail)) throw new AgyImageError('not_logged_in', NOT_LOGGED_IN_MESSAGE);
      if (QUOTA_FAILURE.test(detail)) {
        throw new AgyImageError('cli_failed', `Antigravity quota or rate limit reached; try again later. (${detail.slice(0, 300)})`);
      }
    }
  }
  throw new AgyImageError('no_image', 'Antigravity finished without generating an image (the image-generator subagent was not used, even after one retry). Try rephrasing the prompt.');
}

async function ensureLoggedIn(agyPath: string, options: AgyImageOptions): Promise<void> {
  const cached = agyImageStatusCached();
  const fresh = cached.installed && cached.loggedIn && Date.now() - cached.checkedAt < AUTH_RECHECK_MS;
  if (fresh && !options.checkAuth) return;
  const loggedIn = await (options.checkAuth ?? (async (path: string) => (await readAntigravityAuth(path)).loggedIn))(agyPath);
  setAgyImageStatus({ installed: true, loggedIn, version: cached.version });
  if (!loggedIn) throw new AgyImageError('not_logged_in', NOT_LOGGED_IN_MESSAGE);
}

/** Generate `count` images sequentially through agy. Throws AgyImageError with a clear code. */
export async function callAgyImageProvider(input: AgyImageRequest, options: AgyImageOptions = {}): Promise<AgyImageResult[]> {
  try {
    assertRunBackendRiskAcknowledged('antigravity');
  } catch (error) {
    throw new AgyImageError('risk_not_acknowledged', error instanceof Error ? error.message : String(error));
  }
  if (!isAgyAspectRatio(input.aspectRatio)) throw new Error(`agy does not support aspect ratio ${input.aspectRatio}`);
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > AGY_MAX_IMAGES) {
    throw new Error(`agy count must be an integer between 1 and ${AGY_MAX_IMAGES}`);
  }
  const agyPath = await (options.resolveCli ?? defaultResolveCli)();
  if (!agyPath) {
    setAgyImageStatus({ installed: false, loggedIn: false, version: null, error: 'not installed' });
    throw new AgyImageError('cli_missing', CLI_MISSING_MESSAGE);
  }
  return withAgySlot(async () => {
    if (options.signal?.aborted) throw new AgyImageError('cancelled', 'Image generation was cancelled.');
    const report = (index: number) => {
      let phase = 'generating';
      return (fraction: number, next?: string) => {
        if (next) phase = next;
        options.onProgress?.({
          progress: Math.round(10 + 85 * (index + Math.min(0.95, Math.max(0, fraction))) / input.count),
          phase: input.count > 1 ? `${phase} ${index + 1}/${input.count}` : phase,
        });
      };
    };
    options.onProgress?.({ progress: 5, phase: 'checking Antigravity login' });
    await ensureLoggedIn(agyPath, options);
    const scratchDir = await mkdtemp(join(tmpdir(), 'openchatcut-agy-image-'));
    try {
      const referencePaths: string[] = [];
      for (const [index, file] of input.referenceFiles.entries()) {
        const target = join(scratchDir, `reference-${index + 1}${extname(file).toLowerCase() || '.png'}`);
        await copyFile(file, target);
        referencePaths.push(target);
      }
      const results: AgyImageResult[] = [];
      for (let index = 0; index < input.count; index += 1) {
        const progress = report(index);
        const started = Date.now();
        const ticker = setInterval(() => progress((Date.now() - started) / EXPECTED_RUN_MS), 2000);
        try {
          results.push(await generateOne(agyPath, input, referencePaths, scratchDir, options, progress));
        } finally {
          clearInterval(ticker);
        }
      }
      setAgyImageStatus({ installed: true, loggedIn: true, version: agyImageStatusCached().version });
      return results;
    } finally {
      await rm(scratchDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });
}
