// Regression: an export failed with the compositor error "No frame found at
// position 5647" (a flat-colour 1080×1920 test clip, 17 kb/s, sparse keyframes).
// The cause is the <OffthreadVideo> compositor's frame-cache budget collapsing
// below one decoded frame (see compositor-frame-retry.mjs), not the clip, so
// this reproduces that collapsed budget — exactly, with the user's clip geometry
// — and requires the export path to survive it.
// node remotion/compositor-frame-retry.verify.mjs
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import {
  compositorFrameRetryOptions,
  isCompositorFrameMiss,
  resolveOffthreadVideoCacheBytes,
  withCompositorFrameRetry,
} from './compositor-frame-retry.mjs';
import { renderTimeline, setUploadsDirProvider } from './render.mjs';
import { disposeServeBundle } from './serve-bundle.mjs';

const run = promisify(execFile);
if (!ffmpegPath) throw new Error('ffmpeg-static binary unavailable');
const ffmpeg = (args) => run(ffmpegPath, ['-v', 'error', '-y', ...args]);
// The user's clip, minus the length: a flat colour, ~17 kb/s, one keyframe.
const flatClip = (size, seconds, output, extra = []) => ffmpeg([
  '-f', 'lavfi', '-i', `color=c=blue:s=${size}:r=30:d=${seconds}`, ...extra,
  '-c:v', 'libx264', '-b:v', '17k', '-g', '300', '-pix_fmt', 'yuv420p', output,
]);
const MISS = 'Compositor error: No frame found at position 5647 for source C:\\x\\a.mp4 (original source = http://localhost:3000/media/uploads/a.mp4).';

// --- the retry policy -------------------------------------------------------
assert.equal(isCompositorFrameMiss(new Error(MISS)), true);
assert.equal(isCompositorFrameMiss(MISS), true);
assert.equal(isCompositorFrameMiss(new Error('ffmpeg exited with code 1')), false);
assert.equal(isCompositorFrameMiss(undefined), false);
assert.equal(resolveOffthreadVideoCacheBytes('536870912'), 536870912);
for (const ignored of [undefined, '', '0', '-5', '1.5', 'abc', '1e9']) {
  assert.equal(resolveOffthreadVideoCacheBytes(ignored), null, `CC_RENDER_OFFTHREAD_CACHE_BYTES=${ignored} is ignored`);
}
assert.deepEqual(
  compositorFrameRetryOptions({ codec: 'h264', concurrency: 6, offthreadVideoThreads: 4, offthreadVideoCacheSizeInBytes: 1000 }),
  { codec: 'h264', concurrency: 1, offthreadVideoThreads: 1, offthreadVideoCacheSizeInBytes: null },
);
{
  const calls = [];
  let cleaned = 0;
  const flaky = withCompositorFrameRetry(async (options) => {
    calls.push(options);
    if (calls.length === 1) throw new Error(MISS);
    return 'rendered';
  }, { cleanup: async () => { cleaned += 1; } });
  assert.equal(await flaky({ concurrency: 4, offthreadVideoThreads: 2 }), 'rendered');
  assert.equal(calls.length, 2, 'a frame-cache miss is retried once');
  assert.equal(cleaned, 1, 'the failed attempt is cleaned up before the retry');
  assert.equal(calls[1].concurrency, 1);
  assert.equal(calls[1].offthreadVideoThreads, 1);

  let attempts = 0;
  const alwaysMiss = withCompositorFrameRetry(async () => { attempts += 1; throw new Error(MISS); });
  await assert.rejects(alwaysMiss({}), /No frame found/, 'a second miss propagates');
  assert.equal(attempts, 2, 'the retry happens once, not in a loop');

  attempts = 0;
  const other = withCompositorFrameRetry(async () => { attempts += 1; throw new Error('encoder exploded'); });
  await assert.rejects(other({}), /encoder exploded/);
  assert.equal(attempts, 1, 'other failures are not retried');

  attempts = 0;
  const cancelled = new AbortController();
  cancelled.abort();
  const aborted = withCompositorFrameRetry(async () => { attempts += 1; throw new Error(MISS); }, { signal: cancelled.signal });
  await assert.rejects(aborted({}), /No frame found/);
  assert.equal(attempts, 1, 'a cancelled render is not retried');
}
console.log('compositor-frame-retry.verify: a frame-cache miss is retried once in a fresh compositor, nothing else is');

const directory = await mkdtemp(join(tmpdir(), 'openchatcut-frame-retry-'));
const media = (name) => join(directory, name);
try {
  // --- the failure mode, exactly as reported ---------------------------------
  // A collapsed budget (here: smaller than one 1080×1920 frame) makes a fresh
  // stream asked for source frame 11 + 1 ms fail with the reported position.
  await flatClip('1080x1920', 1, media('flat-1080x1920.mp4'));
  const rendererDist = dirname(createRequire(import.meta.url).resolve('@remotion/renderer'));
  const { startLongRunningCompositor } = await import(pathToFileURL(join(rendererDist, 'compositor', 'compositor.js')).href);
  const extractFrame11 = async (maximumFrameCacheItemsInBytes) => {
    const compositor = startLongRunningCompositor({
      maximumFrameCacheItemsInBytes, logLevel: 'error', indent: false, binariesDirectory: null, extraThreads: 1,
    });
    try {
      return await compositor.executeCommand('ExtractFrame', {
        src: media('flat-1080x1920.mp4'), original_src: media('flat-1080x1920.mp4'),
        time: 11 / 30 + 0.001, transparent: false, tone_mapped: true,
      });
    } finally {
      await compositor.finishCommands();
      await compositor.waitForDone();
    }
  };
  assert.ok((await extractFrame11(null)).length > 0, 'the default budget extracts source frame 11');
  await assert.rejects(extractFrame11(1_000_000), (error) => isCompositorFrameMiss(error)
    && /No frame found at position 5647\b/.test(error.message));
  console.log('compositor-frame-retry.verify: a collapsed compositor budget reproduces "No frame found at position 5647"');

  // --- the export path survives it ------------------------------------------
  const WIDTH = 180;
  const HEIGHT = 320;
  const FRAMES = 45;
  await flatClip(`${WIDTH}x${HEIGHT}`, 2, media('flat.mp4'), [
    '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=24000:duration=2', '-c:a', 'aac', '-ac', '1',
  ]);
  setUploadsDirProvider(() => directory);
  Object.assign(process.env, {
    CC_RENDER_VIDEO_DECODER: 'offthread',
    CC_RENDER_OFFTHREAD_CACHE_BYTES: '1000',
    OPENCHATCUT_RENDER_CONCURRENCY: '2',
    OPENCHATCUT_DISABLE_HARDWARE_ENCODING: '1',
  });
  const state = {
    id: 'frame-retry', fps: 30, width: WIDTH, height: HEIGHT, fit: 'contain',
    items: [{
      id: 'V1-flat', name: 'flat.mp4', kind: 'video', src: '/media/uploads/flat.mp4', track: 'V1',
      startFrame: 0, durationInFrames: FRAMES, srcInFrame: 0, playbackRate: 1, width: WIDTH, height: HEIGHT,
    }],
    tracks: { V1: { kind: 'video' } }, trackOrder: ['V1'], selectedId: null, selectedIds: [], assets: [],
  };
  const warnings = [];
  const warn = console.warn;
  console.warn = (...args) => { warnings.push(args.join(' ')); warn(...args); };
  try {
    await renderTimeline({
      state, outputLocation: media('export.mp4'), codec: 'h264',
      h264Profile: { id: 'libx264', label: 'Software (libx264)', hardware: false, transport: 'server' },
    });
  } finally {
    console.warn = warn;
  }
  assert.ok(warnings.some((line) => /frame cache/i.test(line)),
    'the collapsed budget must have failed the first attempt (else this proves nothing)');
  const { stdout } = await run(ffmpegPath, [
    '-v', 'error', '-i', media('export.mp4'), '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1',
  ], { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
  const frameBytes = WIDTH * HEIGHT * 3;
  assert.equal(stdout.length / frameBytes, FRAMES, 'the export carries every timeline frame');
  for (const index of [0, 11, FRAMES - 1]) {
    const center = (index * frameBytes) + ((HEIGHT / 2) * WIDTH + WIDTH / 2) * 3;
    const [r, g, b] = stdout.subarray(center, center + 3);
    assert.ok(b > 150 && r < 80 && g < 80, `export frame ${index} shows the blue clip, got ${[r, g, b]}`);
  }
  console.log('compositor-frame-retry.verify: the export survives a collapsed compositor budget and shows the clip');
} finally {
  await rm(directory, { recursive: true, force: true });
  await disposeServeBundle();
}
