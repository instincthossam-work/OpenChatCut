// /generate/image with model=agy: an agy run takes ~1 minute, longer than the
// in-browser agent's 30 s tool timeout, so the route answers 202 with a
// generation job (polled through /generate/progress, like submit_video) and the
// images are saved through the same saveImage() path as every other provider.
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createGenerationJob, type GenerationJobSubmission, type GenerationResult } from './generation-jobs.ts';
import { callAgyImageProvider, isAgyAspectRatio, type AgyImageOptions } from './image-agy-provider.ts';
import { localImageAssetPath, type ProviderImage } from './image-provider-clients.ts';
import { assertRunBackendRiskAcknowledged } from '../agent-runs/subscription-run-policy.ts';
import { getKey } from '../keystore.ts';
import {
  agyImageReadyCached, agyImageStatusCached, refreshAgyImageStatus, refreshAgyImageStatusThrottled,
} from '../antigravity/image-status.ts';

/** Generated stills default to 3 s on the timeline, matching src/generate/image.ts. */
const IMAGE_DURATION_SECONDS = 3;

export interface AgyImageJobInput {
  prompt: string;
  aspectRatio?: string;
  count: number;
  referencePaths: string[];
  name?: string;
  operationId?: string;
}

type SaveImage = (image: ProviderImage, fallbackExt: string) => Promise<string>;

const running = new Map<string, AbortController>();

/** Risk acknowledged in Settings and agy installed + logged in (cached probe). */
export function agyImageRouteReady(): boolean {
  return getKey('ANTIGRAVITY_RISK_ACK') === '1' && agyImageReadyCached();
}

function assetName(input: AgyImageJobInput): string {
  const explicit = input.name?.trim();
  if (explicit) return explicit;
  const summary = input.prompt.replace(/\s+/g, ' ').trim().slice(0, 36);
  return `AI image · ${summary}`;
}

/** Validate synchronously (risk gate, references), then queue the agy job. */
export async function submitAgyImageJob(
  input: AgyImageJobInput,
  saveImage: SaveImage,
  providerOptions: Omit<AgyImageOptions, 'signal' | 'onProgress'> = {},
): Promise<GenerationJobSubmission> {
  assertRunBackendRiskAcknowledged('antigravity');
  const aspectRatio = input.aspectRatio ?? '16:9';
  if (!isAgyAspectRatio(aspectRatio)) throw new Error(`agy does not support aspect ratio ${aspectRatio}`);
  const referenceFiles = input.referencePaths.map(localImageAssetPath);
  const name = assetName(input);
  const submitArgs = { model: 'agy', prompt: input.prompt, aspectRatio, count: input.count, referencePaths: input.referencePaths, name };
  return createGenerationJob(
    { kind: 'image', ...submitArgs },
    async (operationId, update) => {
      const controller = new AbortController();
      running.set(operationId, controller);
      try {
        const images = await callAgyImageProvider(
          { prompt: input.prompt, aspectRatio, referenceFiles, count: input.count },
          {
            ...providerOptions,
            signal: controller.signal,
            onProgress: ({ progress, phase }) => { void update({ progress, phase }).catch(() => undefined); },
          },
        );
        await update({ progress: 97, phase: 'saving' });
        const results: GenerationResult[] = [];
        for (const [index, image] of images.entries()) {
          const path = await saveImage({ b64_json: image.b64_json }, 'jpg');
          results.push({
            assetId: randomUUID(), kind: 'image', path,
            name: images.length === 1 ? name : `${name} ${index + 1}`,
            durationSeconds: IMAGE_DURATION_SECONDS, width: image.width, height: image.height,
          });
        }
        return results.length === 1 ? results[0]! : results;
      } finally {
        running.delete(operationId);
      }
    },
    { operationId: input.operationId, provider: 'agy', toolName: 'submit_image', label: name, submitArgs },
  );
}

/** Abort a running agy image job; false when the job is unknown or already settled. */
export function cancelAgyImageJob(jobId: string): boolean {
  const controller = running.get(jobId);
  if (!controller) return false;
  controller.abort();
  return true;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const chunk of req) {
    text += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
    if (text.length > 10_000) throw new Error('request body too large');
  }
  const parsed: unknown = text ? JSON.parse(text) : {};
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
}

/** POST /generate/image-cancel {jobId} — stop a running agy job. */
export async function agyImageCancelMiddleware(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST') { sendJson(res, 405, { error: 'method not allowed — use POST' }); return; }
  try {
    const body = await readBody(req);
    const jobId = typeof body.jobId === 'string' ? body.jobId.trim() : '';
    if (!jobId) { sendJson(res, 400, { error: 'jobId is required' }); return; }
    sendJson(res, 200, { jobId, cancelled: cancelAgyImageJob(jobId) });
  } catch (error) {
    sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
  }
}

/** GET /generate/image-routes — fresh agy readiness for the media-pool dialog. */
export async function agyImageRoutesMiddleware(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') { sendJson(res, 405, { error: 'method not allowed — use GET' }); return; }
  const status = new URL(req.url ?? '/', 'http://local').searchParams.get('refresh') === '1'
    ? await refreshAgyImageStatusThrottled()
    : agyImageStatusCached().checkedAt ? agyImageStatusCached() : await refreshAgyImageStatus();
  sendJson(res, 200, {
    agy: {
      installed: status.installed,
      loggedIn: status.loggedIn,
      version: status.version,
      riskAcknowledged: getKey('ANTIGRAVITY_RISK_ACK') === '1',
      ready: getKey('ANTIGRAVITY_RISK_ACK') === '1' && status.installed && status.loggedIn,
    },
  });
}
