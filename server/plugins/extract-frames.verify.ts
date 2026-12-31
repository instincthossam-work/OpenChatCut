// Runnable check: `npx tsx server/plugins/extract-frames.verify.ts`.
// Verify contact table sampling: the basic properties of uniform sampling, and the selection rule of "change priority + uniform completion"
// (Change points are selected first, those too close to each other are not repeated, too many candidates are evenly distributed in order, and discarded outside the window,
// Exactly the same as uniform sampling when there are no candidates).
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { extractFrameWithDecodeFallback, frameSeekArgs, pickDistinctTimes, sampleTimesMs } from './extract-frames.ts';

const source = await readFile(new URL('./extract-frames.ts', import.meta.url), 'utf8');
assert.doesNotMatch(source, /\bspawn\(ffprobeBin\(\)/, 'ffprobe must use the shared low-priority process launcher');

const inWindow = (times: number[], lo: number, hi: number): boolean =>
  times.every((t) => t >= lo && t < hi);
const ascending = (times: number[]): boolean =>
  times.every((t, i) => i === 0 || t >= times[i - 1]!);

assert.deepEqual(frameSeekArgs(0), [], '静态图片零秒取帧不得在输入前 seek');
assert.deepEqual(frameSeekArgs(1500), ['-ss', '1.5'], '视频正时间继续走快速 seek');

// ── Uniform sampling: equally divided block midpoint, number of bars, interval ──
{
  assert.deepEqual(sampleTimesMs(0, 12000, 6), [1000, 3000, 5000, 7000, 9000, 11000], '等分块中点');
  assert.equal(sampleTimesMs(0, 1000, 99).length, 20, '受 MAX_SAMPLES 上限约束');
  assert.equal(sampleTimesMs(0, 1000, 0).length, 1, 'count 0 至少给 1 个');
}

// ── No candidates → exactly the same as uniform sampling (the fallback path when scene analysis fails) ──
{
  assert.deepEqual(pickDistinctTimes([], 0, 18000, 6), sampleTimesMs(0, 18000, 6), '空候选=均匀取样');
}

// ── Change points are selected first, and the rest are filled up to count using uniform sampling ──
{
  const out = pickDistinctTimes([9000, 12000, 15000], 0, 18000, 6);
  assert.equal(out.length, 6, '补齐到 count');
  for (const t of [9000, 12000, 15000]) assert.ok(out.includes(t), `变化点 ${t} 必须入选`);
  assert.ok(ascending(out) && inWindow(out, 0, 18000), '升序且落在窗口内');
}

// ── Candidates who are too close to each other will not occupy duplicate seats (otherwise one transition will take up multiple places) ──
{
  const out = pickDistinctTimes([9000, 9050, 9100], 0, 18000, 6);
  const near = out.filter((t) => t >= 9000 && t <= 9100);
  assert.equal(near.length, 1, '同一处变化只占一个名额');
}

// ── There are more candidates than places → divide them evenly in order, not all at the beginning ──
{
  const dense = Array.from({ length: 40 }, (_, i) => i * 250); // 0..9750ms dense candidates
  const out = pickDistinctTimes(dense, 0, 10000, 5);
  assert.equal(out.length, 5, '不超过 count');
  assert.ok(out[out.length - 1]! - out[0]! > 5000, `应覆盖整段而非挤在开头(实得 ${out.join(',')})`);
  assert.ok(ascending(out), '升序');
}

// ── Candidates outside the window are discarded ──
{
  const out = pickDistinctTimes([-500, 500, 99000], 0, 3000, 3);
  assert.ok(inWindow(out, 0, 3000), `窗口外候选必须丢弃(实得 ${out.join(',')})`);
  assert.ok(out.includes(500), '窗口内候选保留');
}

// ── The interval that is not the starting point of the window (view_asset_frames will pass fromMs/toMs) ──
{
  const out = pickDistinctTimes([7000], 5000, 9000, 3);
  assert.ok(inWindow(out, 5000, 9000), '相对区间内');
  assert.ok(out.includes(7000), '区间内变化点保留');
}

console.log('extract-frames.verify: ok (均匀取样/空候选兜底/变化优先/近邻去重/均摊/窗口裁剪)');

const work = await mkdtemp(join(tmpdir(), 'cc-extract-fallback-'));
try {
  const out = join(work, 'frame.jpg');
  const hw = ['-hwaccel', 'd3d11va'];
  const calls: string[][] = [];
  const failedDevice = new Error('No device available for decoder: device type d3d11va needed for codec h264.');
  const execute = async (_cmd: string, args: string[]) => {
    calls.push(args);
    if (args.includes('d3d11va')) {
      await writeFile(out, 'partial');
      throw failedDevice;
    }
    await assert.rejects(readFile(out), { code: 'ENOENT' });
    await writeFile(out, 'software-frame');
  };
  const next = await extractFrameWithDecodeFallback('ffmpeg', 'input.mp4', 1500, out, hw, execute);
  assert.deepEqual(next, []);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0]!.filter((arg) => !hw.includes(arg)), calls[1]);
  assert.equal(await readFile(out, 'utf8'), 'software-frame');
  // Request-local mode stays software on later successful frames.
  await extractFrameWithDecodeFallback('ffmpeg', 'input.mp4', 0, out, next, async (_cmd, args) => {
    assert.ok(!args.includes('-hwaccel'));
  });
  // Working hardware succeeds without retry.
  let attempted = 0;
  assert.deepEqual(await extractFrameWithDecodeFallback('ffmpeg', 'input.mp4', 0, out, hw, async () => {
    attempted++;
  }), hw);
  assert.equal(attempted, 1);
  // Non-device failure, other accelerator, or software failure must reject.
  for (const [decode, failure] of [
    [hw, new Error('Invalid data found when processing input')],
    [hw, new Error('ffmpeg timed out')],
    [hw, new Error('Permission denied')],
    [['-hwaccel', 'vaapi'], failedDevice],
    [[], failedDevice],
  ] as const) {
    attempted = 0;
    await assert.rejects(extractFrameWithDecodeFallback('ffmpeg', 'input.mp4', 0, out, decode, async () => {
      attempted++;
      throw failure;
    }), (err) => err === failure);
    assert.equal(attempted, 1);
  }
  const softwareError = new Error('corrupt software decode');
  attempted = 0;
  await assert.rejects(extractFrameWithDecodeFallback('ffmpeg', 'input.mp4', 0, out, hw, async () => {
    attempted++;
    throw attempted === 1 ? failedDevice : softwareError;
  }), (err) => err === softwareError);
  assert.equal(attempted, 2);

  // Opt-in real Windows CPU-only control. No media assets or external provider.
  // A host with a usable D3D11VA GPU must not claim this particular fallback ran.
  if (process.argv.includes('--windows-control')) {
    assert.equal(process.platform, 'win32');
    const src = join(work, 'synthetic.mp4');
    const control = join(work, 'software.jpg');
    const invalid = join(work, 'corrupt.mp4');
    const opts = { timeout: 30_000, stdio: 'pipe' as const };
    const ffmpeg = 'ffmpeg';
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi',
      '-i', 'color=c=teal:s=160x160:r=30:d=1', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', src], opts);
    const softwareArgs = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y'];
    const frameArgs = ['-i', src, '-frames:v', '1', '-q:v', '4'];
    const accelerators = execFileSync(ffmpeg, ['-hide_banner', '-hwaccels'], opts).toString();
    assert.match(accelerators, /\bd3d11va\b/);
    assert.throws(() => execFileSync(ffmpeg, [...softwareArgs, ...hw, ...frameArgs, out], opts),
      (error: unknown) => /No device available for decoder: device type d3d11va|Hardware device setup failed for decoder/i.test(String(error)));
    execFileSync(ffmpeg, [...softwareArgs, ...frameArgs, control], opts);
    const actual = await extractFrameWithDecodeFallback(ffmpeg, src, 0, out, hw);
    assert.deepEqual(actual, []);
    const expected = await readFile(control);
    assert.ok(expected.length > 100);
    assert.deepEqual(await readFile(out), expected);
    await writeFile(invalid, 'not a video');
    await assert.rejects(extractFrameWithDecodeFallback(ffmpeg, invalid, 0, join(work, 'no-frame.jpg'), hw), /Invalid data|moov atom/i);
    console.log('Windows CPU-only control: D3D11VA compiled but unavailable; actual fallback identical to software JPEG; corrupt input rejected');
  }
} finally {
  await rm(work, { recursive: true, force: true });
}
console.log('extract-frames.verify: D3D11VA fallback and failure boundaries ok');
