// Verify the free local motion-video route: request validation, filter
// shape, and a real ffmpeg render probed back (codec/dims/duration).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpegBin, ffprobeBin } from '../media-binaries.ts';
import {
  MOTION_FPS, motionFilter, parseMotionVideoRequest, renderMotionVideo,
} from './motion-video.ts';

// Validation: defaults + rejections (traversal, non-image, bad enums/range).
const ok = parseMotionVideoRequest({ src: '/media/uploads/hero.png' });
assert.deepEqual(ok, { src: '/media/uploads/hero.png', durationSeconds: 5, motion: 'zoom-in', ratio: '9:16' });
for (const bad of [
  { src: '/media/uploads/../secret.png' },
  { src: 'https://example.com/x.png' },
  { src: '/media/uploads/clip.mp4' },
  { src: '/media/uploads/hero.png', durationSeconds: 0 },
  { src: '/media/uploads/hero.png', durationSeconds: 31 },
  { src: '/media/uploads/hero.png', motion: 'spin' },
  { src: '/media/uploads/hero.png', ratio: '4:3' },
]) assert.throws(() => parseMotionVideoRequest(bad), undefined, JSON.stringify(bad));

// Filter: cover-crop headroom + zoompan at target size/fps.
const f = motionFilter('pan-left', '16:9', 4);
assert.ok(f.includes('scale=2560:1440') && f.includes('crop=2560:1440'));
assert.ok(f.includes(`d=${4 * MOTION_FPS}`) && f.includes('s=1280x720') && f.includes(`fps=${MOTION_FPS}`));

// Real render: generated still -> 2s vertical zoom-in clip.
const dir = mkdtempSync(join(tmpdir(), 'occ-motion-'));
try {
  const img = join(dir, 'still.png');
  const out = join(dir, 'out.mp4');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=800x800:duration=1:rate=1',
    '-frames:v', '1', img], { stdio: 'ignore' });
  await renderMotionVideo({ inputPath: img, outputPath: out, durationSeconds: 2, motion: 'zoom-in', ratio: '9:16' });
  assert.ok(statSync(out).size > 0);
  const probe = JSON.parse(execFileSync(ffprobeBin(), [
    '-v', 'error', '-select_streams', 'v:0',
    '-show_entries', 'stream=codec_name,width,height,r_frame_rate',
    '-show_entries', 'format=duration', '-of', 'json', out,
  ], { encoding: 'utf8' })) as {
    streams: { codec_name: string; width: number; height: number }[];
    format: { duration: string };
  };
  assert.equal(probe.streams[0].codec_name, 'h264');
  assert.equal(probe.streams[0].width, 720);
  assert.equal(probe.streams[0].height, 1280);
  const dur = Number(probe.format.duration);
  assert.ok(dur > 1.8 && dur < 2.2, `duration ${dur}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log('motion-video.verify: ok (validation, filter, real 2s 720x1280 h264 render)');
