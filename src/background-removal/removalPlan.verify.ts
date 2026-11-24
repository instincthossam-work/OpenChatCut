// Frame plan, progress mapping, cancel semantics, single-slot job store and engine choice.
// npx tsx src/background-removal/removalPlan.verify.ts
import assert from 'node:assert/strict';
import {
  BackgroundRemovalCancelledError, isRemovalCancelled, normalizeFrameRate, planVideoRemoval,
  removalOutputMime, removalOutputName, removalProgress, removalSourceKind, throwIfRemovalCancelled,
} from './removalPlan';
import {
  BackgroundRemovalBusyError, __resetRemovalJobsForVerification, cancelRemovalJob, dismissRemovalJob,
  getRemovalJobSnapshot, isRemovalJobRunning, runRemovalJob, subscribeRemovalJob,
} from './removalJobs';
import { __setVideoMattingProbe, chooseBackgroundRemovalEngine } from './engines';

// 1. Frame plan: low-res inference, capped even output, CFR frame count for progress.
const plan = planVideoRemoval({ width: 3840, height: 2160, durationSeconds: 10.01, frameRate: 30 });
assert.deepEqual(plan.output, { width: 1920, height: 1080 });
assert.deepEqual(plan.inference, { width: 455, height: 256 });
assert.equal(plan.totalFrames, 301);
assert.equal(plan.frameRate, 30);
const small = planVideoRemoval({ width: 640, height: 360, durationSeconds: 0, frameRate: Number.NaN, maxOutputEdge: 1280 });
assert.deepEqual(small.output, { width: 640, height: 360 }, 'small sources keep their size');
assert.equal(small.frameRate, 30, 'invalid fps falls back to 30');
assert.equal(small.totalFrames, 1, 'unknown duration still reports one frame');
assert.equal(normalizeFrameRate(500), 120);
assert.equal(normalizeFrameRate(23.976), 23.976);

// 2. Progress: phases own disjoint monotone bands, only `done` reaches 1, ratios clamp.
assert.equal(removalProgress('preparing', 5, 10), 0);
const p0 = removalProgress('processing', 0, 300);
const pHalf = removalProgress('processing', 150, 300);
const pEnd = removalProgress('processing', 300, 300);
assert.ok(p0 > 0 && p0 < pHalf && pHalf < pEnd && pEnd <= 0.9);
assert.equal(removalProgress('processing', 900, 300), pEnd, 'over-count clamps');
assert.equal(removalProgress('processing', 1, 0), p0, 'unknown total stays at band start');
const s0 = removalProgress('saving', 0, 1);
const s1 = removalProgress('saving', 1, 1);
assert.ok(s0 >= pEnd && s1 > s0 && s1 < 1);
assert.equal(removalProgress('done', 0, 0), 1);
assert.equal(removalProgress('cancelled', 3, 4), 0);

// 3. Cancel semantics + names.
assert.ok(isRemovalCancelled(new BackgroundRemovalCancelledError()));
assert.ok(isRemovalCancelled(new DOMException('x', 'AbortError')));
assert.ok(isRemovalCancelled(Object.assign(new Error('c'), { name: 'ConversionCanceledError' })));
assert.ok(!isRemovalCancelled(new Error('boom')));
const aborted = new AbortController();
throwIfRemovalCancelled(aborted.signal);
aborted.abort();
assert.throws(() => throwIfRemovalCancelled(aborted.signal), BackgroundRemovalCancelledError);
assert.equal(removalSourceKind('video'), 'video');
assert.equal(removalSourceKind('image'), 'image');
assert.equal(removalSourceKind('audio'), null);
assert.equal(removalSourceKind('gif'), null);
assert.equal(removalOutputName('talk.MP4', 'video'), 'talk-nobg.webm');
assert.equal(removalOutputName('photo-nobg.png', 'image'), 'photo-nobg.png', 'no double suffix');
assert.equal(removalOutputName('  ', 'image'), 'media-nobg.png');
assert.equal(removalOutputMime('video'), 'video/webm');
assert.equal(removalOutputMime('image'), 'image/png');

// 4. Job store: progress snapshots, busy guard, Cancel, external abort, failure, dismiss.
__resetRemovalJobsForVerification();
let notifications = 0;
const unsubscribe = subscribeRemovalJob(() => { notifications += 1; });
{
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const job = runRemovalJob('clip.mp4', async ({ report }) => {
    for (let frame = 1; frame <= 300; frame++) report('processing', frame, 300);
    await gate;
    report('saving', 1, 1);
    return 'asset-1';
  });
  assert.ok(isRemovalJobRunning());
  const mid = getRemovalJobSnapshot();
  assert.equal(mid?.phase, 'processing');
  assert.equal(mid?.framesDone, 300);
  assert.ok(notifications < 120, `per-frame reports are coalesced (${notifications} notifications for 300 frames)`);
  await assert.rejects(runRemovalJob('other', async () => 1), BackgroundRemovalBusyError, 'one job at a time');
  dismissRemovalJob();
  assert.ok(getRemovalJobSnapshot(), 'a running job cannot be dismissed');
  release();
  assert.equal(await job, 'asset-1');
  assert.equal(getRemovalJobSnapshot()?.phase, 'done');
  assert.equal(getRemovalJobSnapshot()?.progress, 1);
  assert.ok(!isRemovalJobRunning());
  dismissRemovalJob();
  assert.equal(getRemovalJobSnapshot(), null);
}
{
  // Cancel mid-run: the next report throws, the job settles as cancelled, the slot frees up.
  let framesSeen = 0;
  let tick!: () => void;
  const job = runRemovalJob('long.mp4', async ({ report, signal }) => {
    for (let frame = 1; frame <= 1000; frame++) {
      if (frame === 4) await new Promise<void>((resolve) => { tick = resolve; });
      report('processing', frame, 1000);
      framesSeen = frame;
    }
    return signal.aborted;
  });
  cancelRemovalJob();
  tick();
  await assert.rejects(job, BackgroundRemovalCancelledError);
  assert.equal(framesSeen, 3, 'no frame is processed after Cancel');
  assert.equal(getRemovalJobSnapshot()?.phase, 'cancelled');
  assert.ok(!isRemovalJobRunning());
}
{
  // An agent run's abort signal cancels too, and a foreign AbortError is normalized.
  const external = new AbortController();
  const job = runRemovalJob('agent.mp4', async ({ signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
  }), external.signal);
  external.abort();
  await assert.rejects(job, BackgroundRemovalCancelledError);
}
{
  const job = runRemovalJob('broken.mp4', async () => { throw new Error('decoder exploded'); });
  await assert.rejects(job, /decoder exploded/);
  const failed = getRemovalJobSnapshot();
  assert.equal(failed?.phase, 'failed');
  assert.equal(failed?.error, 'decoder exploded');
  assert.equal(await runRemovalJob('after-failure.png', async () => 'ok'), 'ok', 'slot is free after a failure');
}
unsubscribe();
__resetRemovalJobsForVerification();

// 5. Engine choice: MediaPipe by default; video-matting only when preferred AND supported.
assert.deepEqual(await chooseBackgroundRemovalEngine(), { engine: 'mediapipe' });
const unavailable = await chooseBackgroundRemovalEngine('video-matting');
assert.equal(unavailable.engine, 'mediapipe');
assert.match(unavailable.fallbackReason ?? '', /not installed/);
__setVideoMattingProbe(async () => { throw new Error('no WebGPU adapter'); });
assert.match((await chooseBackgroundRemovalEngine('video-matting')).fallbackReason ?? '', /no WebGPU adapter/);
__setVideoMattingProbe(null);

console.log('background-removal plan/progress/cancel/job checks passed');
