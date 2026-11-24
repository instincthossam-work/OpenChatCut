import { execFile } from 'node:child_process';
import type { AntigravityAccountSummary, AntigravityAgentModel } from '../../shared/antigravity-agent.ts';
import { antigravityCommand } from './command.ts';
import { inspectAntigravityInstallation } from './installation.ts';
import { AgyModelsProbe } from './models-probe.ts';

const MODELS_TIMEOUT_MS = 15_000;

export class AntigravityProcessError extends Error {
  constructor(message = 'Antigravity CLI is unavailable.') {
    super(message);
    this.name = 'AntigravityProcessError';
  }
}

function parseModelsOutput(output: string): AntigravityAgentModel[] {
  const lines = output.split('\n').map((line) => line.trim()).filter(Boolean);
  const models: AntigravityAgentModel[] = [];
  for (const line of lines) {
    if (line.startsWith('Fetching available models') || line.startsWith('Usage of')) continue;
    const parts = line.split('\t');
    const id = parts[0]?.trim();
    if (!id) continue;
    const label = parts[1]?.trim() || id;
    const isGemini = id.toLowerCase().startsWith('gemini');
    const isClaude = id.toLowerCase().startsWith('claude');
    const contextWindowTokens = isGemini ? 1_048_576 : isClaude ? 200_000 : 128_000;
    models.push({
      id,
      label,
      isDefault: id === 'gemini-3.8-flash-high' || id.includes('flash-high') || models.length === 0,
      supportsTools: true,
      supportsVision: true,
      contextWindowTokens,
      maxInputTokens: null,
      maxOutputTokens: null,
      supportedReasoningEfforts: ['low', 'medium', 'high'],
    });
  }
  // Ensure at least one default
  if (models.length > 0 && !models.some((m) => m.isDefault)) {
    (models[0] as { isDefault: boolean }).isDefault = true;
  }
  return models;
}

/** Spawn `agy models` once; resolves the parsed list, rejects with the CLI's message. */
export function runAgyModelsCommand(resolvedPath: string): Promise<readonly AntigravityAgentModel[]> {
  const command = antigravityCommand(resolvedPath, ['models']);
  const { promise, resolve, reject } = Promise.withResolvers<readonly AntigravityAgentModel[]>();

  execFile(command.executable, command.args, {
    encoding: 'utf8',
    timeout: MODELS_TIMEOUT_MS,
    maxBuffer: 256 * 1024,
    windowsHide: true,
    windowsVerbatimArguments: command.windowsVerbatimArguments,
  }, (error, stdout, stderr) => {
    if (error) {
      reject(new Error(stderr.trim() || stdout.trim() || error.message));
      return;
    }
    resolve(parseModelsOutput(stdout));
  });

  return promise;
}

// `agy models` is a network call against the user's Google account, and the
// settings UI polls /status. Login state and the model list come from the same
// command, so both readers share one cached, deduplicated, rate-limited probe
// (see models-probe.ts / probe-policy.ts): a success is trusted for 5 minutes,
// a failure or an explicit refresh re-probes at most every 30 s.
const modelsProbe = new AgyModelsProbe(runAgyModelsCommand);

export interface AgyProbeRequest {
  /** Client asked for a re-check (`?refresh=1`); still rate-limited. */
  readonly refresh?: boolean;
}

export async function listAntigravityModels(
  agyPath?: string,
  request: AgyProbeRequest = {},
): Promise<readonly AntigravityAgentModel[]> {
  const resolvedPath = agyPath ?? (await inspectAntigravityInstallation()).path;
  if (!resolvedPath) throw new AntigravityProcessError('Antigravity CLI is not installed.');
  const result = await modelsProbe.probe(resolvedPath, request);
  if (!result.ok) throw new AntigravityProcessError(`Failed to discover Antigravity models: ${result.error}`);
  return result.value;
}

export async function readAntigravityAuth(
  agyPath: string,
  request: AgyProbeRequest = {},
): Promise<AntigravityAccountSummary> {
  const result = await modelsProbe.probe(agyPath, request);
  return { loggedIn: result.ok };
}

/** Test seam. */
export function resetAntigravityClientCacheForTest(): void {
  modelsProbe.reset();
}

export async function antigravityModelFacts(modelId: string): Promise<AntigravityAgentModel | null> {
  if (!modelId) return null;
  const fresh = modelsProbe.fresh();
  const last = modelsProbe.peek();
  const models = fresh?.ok
    ? fresh.value
    : await listAntigravityModels().catch(() => (last?.ok ? last.value : []));
  return models.find((m) => m.id === modelId) ?? null;
}
