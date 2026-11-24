// Media-pool image generation run: POST /generate/image, poll the generation job
// for job-based routes (agy ≈ 1 minute), import results into the pool. The run is
// owned by the toolbar so closing the dialog never loses a finished image.
import { useCallback, useEffect, useRef, useState } from 'react';
import { cancelImageJob, postImageGeneration } from '../generate/image';
import type { MobileUploadRecord } from './mobileUploadApi';

export interface GeneratedImage { path: string; name: string; width?: number; height?: number }

export type ImageGenerationState =
  | { phase: 'idle' }
  | { phase: 'running'; startedAt: number; progress: number; step?: string; jobId?: string }
  | { phase: 'done'; images: GeneratedImage[]; elapsedMs: number }
  | { phase: 'error'; message: string; code?: string };

export interface ImageGenerationRequest {
  model?: string;
  prompt: string;
  name: string;
  aspectRatio: string;
  count: number;
  referencePaths: string[];
}

interface ProgressReport {
  status?: string;
  progress?: number;
  phase?: string;
  error?: string;
  code?: string;
  result?: { path?: string; name?: string; width?: number; height?: number };
  results?: Array<{ path?: string; name?: string; width?: number; height?: number }>;
}

const POLL_INTERVAL_MS = 2000;
const MAX_WAIT_MS = 15 * 60_000;

class GenerationFailure extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) { super(message); this.code = code; }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function readReport(jobId: string): Promise<ProgressReport> {
  const response = await fetch('/generate/progress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'status', target: 'generation', jobIds: [jobId] }),
  });
  const body = await response.json().catch(() => ({})) as { reports?: ProgressReport[]; error?: string };
  if (!response.ok) throw new GenerationFailure(body.error ?? `generation progress failed (${response.status})`);
  return body.reports?.[0] ?? { status: 'not_found' };
}

function extensionOf(path: string): string {
  return /\.(png|jpe?g|webp)$/i.exec(path)?.[1]?.toLowerCase() ?? 'jpg';
}

/** Server file → the record shape the pool's server-file importer accepts. */
export function generatedImageRecord(image: GeneratedImage, now = Date.now()): MobileUploadRecord {
  const ext = extensionOf(image.path);
  const base = image.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'AI image';
  return {
    id: crypto.randomUUID?.() ?? `generated_${now}`,
    name: `${base}.${ext === 'jpeg' ? 'jpg' : ext}`,
    mime: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg',
    bytes: 0,
    path: image.path,
    createdAt: now,
  };
}

export function useImageGeneration(onImport?: (record: MobileUploadRecord) => Promise<void>) {
  const [state, setState] = useState<ImageGenerationState>({ phase: 'idle' });
  const current = useRef<{ cancelled: boolean; jobId?: string } | null>(null);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const update = useCallback((next: ImageGenerationState) => { if (mounted.current) setState(next); }, []);

  const pollJob = useCallback(async (jobId: string, token: { cancelled: boolean }, startedAt: number, fallbackName: string) => {
    while (!token.cancelled) {
      if (Date.now() - startedAt > MAX_WAIT_MS) throw new GenerationFailure('Image generation is taking too long; check again later.', 'timeout');
      const report = await readReport(jobId);
      if (report.status === 'succeeded') {
        const results = report.results?.length ? report.results : report.result ? [report.result] : [];
        return results.filter((result) => result.path).map((result) => ({
          path: result.path!, name: result.name ?? fallbackName, width: result.width, height: result.height,
        }));
      }
      if (report.status === 'failed') throw new GenerationFailure(report.error ?? 'Image generation failed.', report.code);
      if (report.status === 'not_found') throw new GenerationFailure('The generation job was lost (server restarted?).', 'not_found');
      update({ phase: 'running', startedAt, progress: report.progress ?? 0, step: report.phase, jobId });
      await sleep(POLL_INTERVAL_MS);
    }
    return [];
  }, [update]);

  const start = useCallback(async (request: ImageGenerationRequest) => {
    if (current.current && !current.current.cancelled) return;
    const token: { cancelled: boolean; jobId?: string } = { cancelled: false };
    current.current = token;
    const startedAt = Date.now();
    update({ phase: 'running', startedAt, progress: 0 });
    try {
      const response = await postImageGeneration({ ...request });
      let images: GeneratedImage[];
      if (response.kind === 'paths') {
        images = response.paths.map((path, index) => ({
          path, width: response.width, height: response.height,
          name: response.paths.length === 1 ? request.name : `${request.name} ${index + 1}`,
        }));
      } else {
        token.jobId = response.job.jobId;
        if (token.cancelled) { void cancelImageJob(token.jobId).catch(() => false); return; }
        update({ phase: 'running', startedAt, progress: 0, jobId: token.jobId });
        images = await pollJob(token.jobId, token, startedAt, request.name);
      }
      if (token.cancelled) return;
      if (!images.length) throw new GenerationFailure('Image generation returned no images.', 'no_image');
      for (const image of images) await onImport?.(generatedImageRecord(image));
      update({ phase: 'done', images, elapsedMs: Date.now() - startedAt });
    } catch (error) {
      if (token.cancelled) return;
      update({
        phase: 'error',
        message: error instanceof Error ? error.message : String(error),
        code: error instanceof GenerationFailure ? error.code : undefined,
      });
    } finally {
      if (current.current === token) current.current = null;
    }
  }, [onImport, pollJob, update]);

  const cancel = useCallback(async () => {
    const token = current.current;
    if (!token) return;
    token.cancelled = true;
    current.current = null;
    update({ phase: 'error', message: 'Image generation was cancelled.', code: 'cancelled' });
    if (token.jobId) await cancelImageJob(token.jobId).catch(() => false);
  }, [update]);

  const reset = useCallback(() => { if (!current.current) update({ phase: 'idle' }); }, [update]);

  return { state, start, cancel, reset };
}

export type ImageGeneration = ReturnType<typeof useImageGeneration>;
