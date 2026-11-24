import type { MediaAsset, TimelineState } from '../editor/types';

export interface SubmitImageArgs {
  /** 'agy' = Google AI Pro subscription through the local Antigravity CLI (async job, JPEG). */
  model?: 'gpt-image-2' | 'nano-banana' | 'image-01' | 'wavespeed' | 'byteplus' | 'grok-imagine' | 'fal' | 'agy';
  /** Explicit curated Fal model ID; omitted uses the saved Fal default. */
  falModel?: string;
  prompt: string;
  name: string;
  aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4' | '3:2' | '2:3' | '4:5' | '5:4' | '21:9' | 'auto' | '4:1' | '1:4' | '8:1' | '1:8';
  imageSize?: '512px' | '0.5K' | '1K' | '2K' | '4K';
  /** GPT Image 2 or MiniMax image-01 custom dimensions. Must be provided together. */
  width?: number;
  height?: number;
  quality?: 'low' | 'medium' | 'high' | 'auto';
  referenceAssetIds?: string[];
  /** GPT Image edit mask; transparent pixels are replaced. */
  maskAssetId?: string;
  count?: number;
  /** GPT Image only. */
  background?: 'transparent' | 'opaque' | 'auto';
  /** GPT Image only. */
  moderation?: 'low' | 'auto';
  /** GPT Image edits only. */
  inputFidelity?: 'low' | 'high';
  /** GPT Image output encoding. */
  outputFormat?: 'png' | 'jpeg' | 'webp';
  /** GPT Image JPEG/WebP compression, 0–100. */
  outputCompression?: number;
  /** MiniMax image-01 only. */
  seed?: number;
  /** MiniMax image-01 only: prompt_optimizer (official default false). */
  promptOptimizer?: boolean;
}

interface ImageResponse {
  paths?: string[];
  width?: number;
  height?: number;
  error?: string;
  operationId?: string;
  jobId?: string;
  status?: string;
}

/** 202 answer for long-running image providers (agy): poll /generate/progress. */
export interface ImageGenerationJob {
  operationId: string;
  jobId: string;
  status: 'queued';
}

export type SubmitImageOutcome =
  | { kind: 'assets'; assets: MediaAsset[] }
  | { kind: 'job'; job: ImageGenerationJob };

const newId = () => crypto.randomUUID?.() ?? `generated_${Date.now()}_${Math.random().toString(36).slice(2)}`;

export type ImageGenerationResponse =
  | { kind: 'paths'; paths: string[]; width?: number; height?: number }
  | { kind: 'job'; job: ImageGenerationJob };

/** Raw POST /generate/image with server paths (`referencePaths`), for UI callers. */
export async function postImageGeneration(body: Record<string, unknown>): Promise<ImageGenerationResponse> {
  const response = await fetch('/generate/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({})) as ImageResponse;
  if (!response.ok) throw new Error(result.error ?? `image generation failed (${response.status})`);
  if (response.status === 202 && result.jobId) {
    return { kind: 'job', job: { operationId: result.operationId ?? result.jobId, jobId: result.jobId, status: 'queued' } };
  }
  if (!result.paths?.length) throw new Error('image generation returned no assets');
  return { kind: 'paths', paths: result.paths, width: result.width, height: result.height };
}

/** Submit an image request; synchronous providers return assets, agy returns a job. */
export async function requestImage(args: SubmitImageArgs, state: TimelineState): Promise<SubmitImageOutcome> {
  const prompt = args.prompt.trim();
  const name = args.name.trim();
  if (!prompt) throw new Error('prompt is required');
  if (!name) throw new Error('name is required');
  const referencePaths = (args.referenceAssetIds ?? []).map((id) => {
    const asset = (state.assets ?? []).find((candidate) => candidate.id === id);
    if (!asset) throw new Error(`reference asset not found: ${id}`);
    if (asset.kind !== 'image') throw new Error(`reference asset is not an image: ${id}`);
    return asset.src;
  });
  const maskPath = args.maskAssetId
    ? (() => {
      const asset = (state.assets ?? []).find((candidate) => candidate.id === args.maskAssetId);
      if (!asset) throw new Error(`mask asset not found: ${args.maskAssetId}`);
      if (asset.kind !== 'image') throw new Error(`mask asset is not an image: ${args.maskAssetId}`);
      return asset.src;
    })()
    : undefined;

  const result = await postImageGeneration({ ...args, prompt, name, referencePaths, maskPath });
  if (result.kind === 'job') return result;
  // a still defaults to 3s (CapCut-style photo default) — 5s felt too long on
  // a fresh timeline; trim/extend per clip as needed.
  const durationInFrames = Math.round(state.fps * 3);
  return {
    kind: 'assets',
    assets: result.paths.map((src, index) => ({
      id: newId(),
      name: result.paths.length === 1 ? name : `${name} ${index + 1}`,
      kind: 'image',
      src,
      durationInFrames,
      width: result.width,
      height: result.height,
    })),
  };
}

/** Synchronous-provider convenience wrapper; job-based providers must use requestImage. */
export async function submitImage(args: SubmitImageArgs, state: TimelineState): Promise<MediaAsset[]> {
  const outcome = await requestImage(args, state);
  if (outcome.kind === 'job') throw new Error(`image generation continues as job ${outcome.job.jobId}; poll /generate/progress`);
  return outcome.assets;
}

/** Ask the server to stop a running agy image job. */
export async function cancelImageJob(jobId: string): Promise<boolean> {
  const response = await fetch('/generate/image-cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobId }),
  });
  const body = await response.json().catch(() => ({})) as { cancelled?: boolean };
  return body.cancelled === true;
}

export interface AgyImageRouteStatus {
  installed: boolean;
  loggedIn: boolean;
  version: string | null;
  riskAcknowledged: boolean;
  ready: boolean;
}

/** Fresh agy readiness (installed / logged in / risk acknowledged) from the server. */
export async function fetchAgyImageRoute(refresh = false): Promise<AgyImageRouteStatus | null> {
  const response = await fetch(`/generate/image-routes${refresh ? '?refresh=1' : ''}`).catch(() => null);
  if (!response?.ok) return null;
  const body = await response.json().catch(() => null) as { agy?: AgyImageRouteStatus } | null;
  return body?.agy ?? null;
}
