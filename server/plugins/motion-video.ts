// POST /generate/motion-video — free local "motion video" route: turn one
// or more still images from the media pool into a camera-move clip
// (Ken Burns zoom / pan per scene, crossfades between scenes, optional
// voice/music track muxed in) rendered on this machine with ffmpeg. No
// provider, no API key, no spend — this is the subscription/free video
// path: generate the stills with a subscription image model (e.g.
// Antigravity/Google AI Pro), voice with Edge TTS, then assemble locally.
// Output lands in the uploads dir like every generated asset.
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
export const MOTION_MAX_SCENES = 12;
export const MOTION_MAX_TOTAL_SECONDS = 120;
export const MOTION_CROSSFADE_SECONDS = 0.5;
export const MOTION_FPS = 30;
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.avif']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac']);
const MAX_JSON = 32 * 1024;
const RENDER_TIMEOUT_MS = 5 * 60_000;

export interface MotionSceneRequest {
  src: string;
  motion: MotionKind;
}

export interface MotionVideoRequest {
  /** First scene's src (kept for single-image callers). */
  src: string;
  scenes: MotionSceneRequest[];
  /** Optional voice/music track from the media pool, fitted to the clip. */
  audioSrc?: string;
  /** Seconds per scene. */
  durationSeconds: number;
  /** Default camera move for scenes that do not name their own. */
  motion: MotionKind;
  ratio: MotionRatio;
  /** Whole clip length after crossfades. */
  totalSeconds: number;
}

/** Whole clip length: scenes back to back minus the crossfade overlaps. */
export function motionTotalSeconds(sceneCount: number, perSceneSeconds: number): number {
  if (sceneCount <= 1) return perSceneSeconds;
  return sceneCount * perSceneSeconds - (sceneCount - 1) * MOTION_CROSSFADE_SECONDS;
}

function parseMotion(value: unknown, fallback: MotionKind): MotionKind {
  const motion = String(value ?? fallback) as MotionKind;
  if (!MOTION_KINDS.includes(motion)) throw new Error(`motion must be one of ${MOTION_KINDS.join(', ')}`);
  return motion;
}

function parseSceneSrc(value: unknown): string {
  const src = String(value ?? '').trim();
  const name = uploadNameFromSrc(src);
  if (!name) throw new Error('scene src must be /media/uploads/<safe-name>');
  if (!IMAGE_EXTS.has(extname(name).toLowerCase())) {
    throw new Error('motion video needs still images (png/jpg/webp)');
  }
  return src;
}

/** Validate + normalize an untrusted request body; throws with a user message. */
export function parseMotionVideoRequest(body: unknown): MotionVideoRequest {
  const b = (body ?? {}) as Record<string, unknown>;
  const motion = parseMotion(b.motion, 'zoom-in');
  let scenes: MotionSceneRequest[];
  if (Array.isArray(b.scenes)) {
    if (b.scenes.length === 0) throw new Error('scenes must not be empty');
    if (b.scenes.length > MOTION_MAX_SCENES) {
      throw new Error(`scenes must be at most ${MOTION_MAX_SCENES}`);
    }
    scenes = b.scenes.map((raw) => {
      const s = (raw ?? {}) as Record<string, unknown>;
      return { src: parseSceneSrc(s.src), motion: parseMotion(s.motion, motion) };
    });
  } else {
    scenes = [{ src: parseSceneSrc(b.src), motion }];
  }
  let audioSrc: string | undefined;
  if (b.audioSrc !== undefined && String(b.audioSrc).trim() !== '') {
    audioSrc = String(b.audioSrc).trim();
    const name = uploadNameFromSrc(audioSrc);
    if (!name) throw new Error('audioSrc must be /media/uploads/<safe-name>');
    if (!AUDIO_EXTS.has(extname(name).toLowerCase())) {
      throw new Error('audioSrc must be an audio file (mp3/wav/m4a/aac/ogg/flac)');
    }
  }
  const durationSeconds = Number(b.durationSeconds ?? 5);
  if (!Number.isFinite(durationSeconds)
    || durationSeconds < MOTION_MIN_SECONDS || durationSeconds > MOTION_MAX_SECONDS) {
    throw new Error(`durationSeconds must be ${MOTION_MIN_SECONDS}–${MOTION_MAX_SECONDS}`);
  }
  const totalSeconds = motionTotalSeconds(scenes.length, durationSeconds);
  if (totalSeconds > MOTION_MAX_TOTAL_SECONDS) {
    throw new Error(`whole clip must be at most ${MOTION_MAX_TOTAL_SECONDS} seconds`);
  }
  const ratio = String(b.ratio ?? '9:16') as MotionRatio;
  if (!(ratio in MOTION_RATIOS)) throw new Error(`ratio must be one of ${Object.keys(MOTION_RATIOS).join(', ')}`);
  return { src: scenes[0].src, scenes, audioSrc, durationSeconds, motion, ratio, totalSeconds };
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

/**
 * filter_complex for a scene sequence: each still becomes a camera-move
 * segment of exactly perSceneSeconds, segments join with crossfades, and an
 * optional audio input (index = scene count) is padded/trimmed to the clip.
 */
export function motionSequenceFilter(args: {
  motions: MotionKind[];
  ratio: MotionRatio;
  perSceneSeconds: number;
  hasAudio: boolean;
}): string {
  const frames = Math.max(1, Math.round(args.perSceneSeconds * MOTION_FPS));
  const parts = args.motions.map((motion, i) =>
    `[${i}:v]${motionFilter(motion, args.ratio, args.perSceneSeconds)}`
    + `,trim=end_frame=${frames},setpts=N/(${MOTION_FPS}*TB),settb=AVTB[v${i}]`);
  let current = 'v0';
  for (let i = 1; i < args.motions.length; i++) {
    const offset = (i * (args.perSceneSeconds - MOTION_CROSSFADE_SECONDS)).toFixed(3);
    const out = i === args.motions.length - 1 ? 'vout' : `vx${i}`;
    parts.push(`[${current}][v${i}]xfade=transition=fade:duration=${MOTION_CROSSFADE_SECONDS}:offset=${offset}[${out}]`);
    current = out;
  }
  if (args.motions.length === 1) parts.push('[v0]null[vout]');
  if (args.hasAudio) {
    const total = motionTotalSeconds(args.motions.length, args.perSceneSeconds);
    parts.push(`[${args.motions.length}:a]aresample=44100,apad,atrim=0:${total.toFixed(3)},asetpts=N/SR/TB[aout]`);
  }
  return parts.join(';');
}

function runFfmpeg(ffmpegArgs: string[]): Promise<void> {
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

export function renderMotionSequence(args: {
  scenes: { inputPath: string; motion: MotionKind }[];
  audioPath?: string;
  outputPath: string;
  /** Seconds per scene. */
  durationSeconds: number;
  ratio: MotionRatio;
}): Promise<void> {
  const total = motionTotalSeconds(args.scenes.length, args.durationSeconds);
  const ffmpegArgs = ['-y', ...ffmpegThreadArgs()];
  for (const scene of args.scenes) ffmpegArgs.push('-loop', '1', '-i', scene.inputPath);
  if (args.audioPath) ffmpegArgs.push('-i', args.audioPath);
  ffmpegArgs.push(
    '-filter_complex', motionSequenceFilter({
      motions: args.scenes.map((s) => s.motion),
      ratio: args.ratio,
      perSceneSeconds: args.durationSeconds,
      hasAudio: Boolean(args.audioPath),
    }),
    '-map', '[vout]',
    ...(args.audioPath ? ['-map', '[aout]', '-c:a', 'aac', '-b:a', '160k'] : []),
    '-t', total.toFixed(3),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
    '-movflags', '+faststart', '-f', 'mp4',
    args.outputPath,
  );
  return runFfmpeg(ffmpegArgs);
}

export function renderMotionVideo(args: {
  inputPath: string;
  outputPath: string;
  durationSeconds: number;
  motion: MotionKind;
  ratio: MotionRatio;
}): Promise<void> {
  return renderMotionSequence({
    scenes: [{ inputPath: args.inputPath, motion: args.motion }],
    outputPath: args.outputPath,
    durationSeconds: args.durationSeconds,
    ratio: args.ratio,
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
        const scenes: { inputPath: string; motion: MotionKind }[] = [];
        for (const scene of request.scenes) {
          const name = uploadNameFromSrc(scene.src) as string;
          const inputPath = resolveUploadFile(name);
          if (!inputPath) {
            sendJson(res, 404, { error: `media not found: ${name}` });
            return;
          }
          scenes.push({ inputPath, motion: scene.motion });
        }
        let audioPath: string | undefined;
        if (request.audioSrc) {
          const audioName = uploadNameFromSrc(request.audioSrc) as string;
          audioPath = resolveUploadFile(audioName) ?? undefined;
          if (!audioPath) {
            sendJson(res, 404, { error: `media not found: ${audioName}` });
            return;
          }
        }
        const name = uploadNameFromSrc(request.src) as string;
        const stem = name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_\u0600-\u06FF-]+/g, '_').slice(0, 60) || 'image';
        const outName = `${stem}.motion-${request.scenes.length}scenes-${Date.now()}.mp4`;
        const dir = uploadDir();
        const partPath = join(dir, `.${outName}.part`);
        const outPath = join(dir, outName);
        try {
          await mkdir(dir, { recursive: true });
          await renderMotionSequence({
            scenes, audioPath, outputPath: partPath,
            durationSeconds: request.durationSeconds, ratio: request.ratio,
          });
          const info = await stat(partPath);
          if (!info.isFile() || info.size === 0) throw new Error('motion render produced no file');
          await rename(partPath, outPath);
          sendJson(res, 200, {
            path: `/media/uploads/${outName}`,
            durationSeconds: request.totalSeconds,
            scenes: request.scenes.length,
            hasAudio: Boolean(audioPath),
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
