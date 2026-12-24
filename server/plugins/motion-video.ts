// POST /generate/motion-video — free local "motion video" route: turn one
// still image from the media pool into a camera-move clip (Ken Burns zoom /
// pan) rendered on this machine with ffmpeg. No provider, no API key, no
// spend — this is the subscription/free video path: generate the still with
// a subscription image model (e.g. Antigravity/Google AI Pro), then move it
// locally. Output lands in the uploads dir like every generated asset.
import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { mkdir, rename, stat, unlink } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { isSafeUploadName, resolveUploadFile, uploadDir } from '../media-dir.ts';
import { ffmpegBin } from '../media-binaries.ts';
import { ffmpegThreadArgs, spawnMediaProcess } from '../media-process.ts';

export const MOTION_KINDS = ['zoom-in', 'zoom-out', 'pan-left', 'pan-right'] as const;
export type MotionKind = (typeof MOTION_KINDS)[number];

export const MOTION_RATIOS = {
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
  '1:1': { width: 1080, height: 1080 },
} as const;
export type MotionRatio = keyof typeof MOTION_RATIOS;

export const MOTION_MIN_SECONDS = 1;
export const MOTION_MAX_SECONDS = 30;
export const MOTION_FPS = 30;
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.avif']);
const MAX_JSON = 8 * 1024;
const RENDER_TIMEOUT_MS = 5 * 60_000;

export interface MotionVideoRequest {
  src: string;
  durationSeconds: number;
  motion: MotionKind;
  ratio: MotionRatio;
}

/** Validate + normalize an untrusted request body; throws with a user message. */
export function parseMotionVideoRequest(body: unknown): MotionVideoRequest {
  const b = (body ?? {}) as Record<string, unknown>;
  const src = String(b.src ?? '').trim();
  const name = uploadNameFromSrc(src);
  if (!name) throw new Error('src must be /media/uploads/<safe-name>');
  if (!IMAGE_EXTS.has(extname(name).toLowerCase())) {
    throw new Error('motion video needs a still image (png/jpg/webp)');
  }
  const durationSeconds = Number(b.durationSeconds ?? 5);
  if (!Number.isFinite(durationSeconds)
    || durationSeconds < MOTION_MIN_SECONDS || durationSeconds > MOTION_MAX_SECONDS) {
    throw new Error(`durationSeconds must be ${MOTION_MIN_SECONDS}–${MOTION_MAX_SECONDS}`);
  }
  const motion = String(b.motion ?? 'zoom-in') as MotionKind;
  if (!MOTION_KINDS.includes(motion)) throw new Error(`motion must be one of ${MOTION_KINDS.join(', ')}`);
  const ratio = String(b.ratio ?? '9:16') as MotionRatio;
  if (!(ratio in MOTION_RATIOS)) throw new Error(`ratio must be one of ${Object.keys(MOTION_RATIOS).join(', ')}`);
  return { src, durationSeconds, motion, ratio };
}

function uploadNameFromSrc(src: string): string | null {
  let clean: string;
  try {
    clean = decodeURIComponent((src.split('?')[0] ?? '').trim());
  } catch {
    return null;
  }
  const m = clean.match(/^\/media\/uploads\/([^/]+)$/);
  if (!m) return null;
  return isSafeUploadName(m[1]) ? m[1] : null;
}

/**
 * ffmpeg filter: cover-crop the still to 2x the output (headroom so zoompan
 * stays smooth), then animate zoom/pan over exactly duration*fps frames.
 */
export function motionFilter(motion: MotionKind, ratio: MotionRatio, durationSeconds: number): string {
  const { width, height } = MOTION_RATIOS[ratio];
  const frames = Math.max(1, Math.round(durationSeconds * MOTION_FPS));
  const zoomStep = (0.5 / frames).toFixed(6);
  const panStep = (0.2 / frames).toFixed(6);
  const centerX = 'iw/2-(iw/zoom/2)';
  const centerY = 'ih/2-(ih/zoom/2)';
  const zp = {
    'zoom-in': `z='min(1+${zoomStep}*on,1.5)':x='${centerX}':y='${centerY}'`,
    'zoom-out': `z='max(1.5-${zoomStep}*on,1)':x='${centerX}':y='${centerY}'`,
    'pan-left': `z='1.2':x='(iw-iw/zoom)*(0.5+${panStep}*on)':y='${centerY}'`,
    'pan-right': `z='1.2':x='(iw-iw/zoom)*(0.5-${panStep}*on)':y='${centerY}'`,
  }[motion];
  return [
    `scale=${width * 2}:${height * 2}:force_original_aspect_ratio=increase`,
    `crop=${width * 2}:${height * 2}`,
    `zoompan=${zp}:d=${frames}:s=${width}x${height}:fps=${MOTION_FPS}`,
    'format=yuv420p',
  ].join(',');
}

export function renderMotionVideo(args: {
  inputPath: string;
  outputPath: string;
  durationSeconds: number;
  motion: MotionKind;
  ratio: MotionRatio;
}): Promise<void> {
  const ffmpegArgs = [
    '-y', ...ffmpegThreadArgs(),
    '-loop', '1', '-i', args.inputPath,
    '-vf', motionFilter(args.motion, args.ratio, args.durationSeconds),
    '-frames:v', String(Math.max(1, Math.round(args.durationSeconds * MOTION_FPS))),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
    '-movflags', '+faststart', '-f', 'mp4',
    args.outputPath,
  ];
  return new Promise((resolve, reject) => {
    const child = spawnMediaProcess(ffmpegBin(), ffmpegArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr?.on('data', (c: Buffer) => { stderr = (stderr + c.toString()).slice(-4000); });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('motion video render timed out'));
    }, RENDER_TIMEOUT_MS);
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg motion render failed (${code}): ${stderr.split('\n').slice(-3).join(' ')}`));
    });
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_JSON) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (err) { reject(err); }
    });
    req.on('error', reject);
  });
}

export function motionVideoPlugin(): Plugin {
  return {
    name: 'openchatcut-motion-video',
    configureServer(server) {
      server.middlewares.use('/generate/motion-video', async (req, res) => {
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'method not allowed — use POST' });
          return;
        }
        let request: MotionVideoRequest;
        try {
          request = parseMotionVideoRequest(await readJson(req));
        } catch (err) {
          sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
          return;
        }
        const name = uploadNameFromSrc(request.src) as string;
        const inputPath = resolveUploadFile(name);
        if (!inputPath) {
          sendJson(res, 404, { error: `media not found: ${name}` });
          return;
        }
        const stem = name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_\u0600-\u06FF-]+/g, '_').slice(0, 60) || 'image';
        const outName = `${stem}.motion-${request.motion}-${Date.now()}.mp4`;
        const dir = uploadDir();
        const partPath = join(dir, `.${outName}.part`);
        const outPath = join(dir, outName);
        try {
          await mkdir(dir, { recursive: true });
          await renderMotionVideo({
            inputPath, outputPath: partPath,
            durationSeconds: request.durationSeconds,
            motion: request.motion, ratio: request.ratio,
          });
          const info = await stat(partPath);
          if (!info.isFile() || info.size === 0) throw new Error('motion render produced no file');
          await rename(partPath, outPath);
          sendJson(res, 200, {
            path: `/media/uploads/${outName}`,
            durationSeconds: request.durationSeconds,
            motion: request.motion,
            ratio: request.ratio,
          });
        } catch (err) {
          await unlink(partPath).catch(() => undefined);
          sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
        }
      });
    },
  };
}
