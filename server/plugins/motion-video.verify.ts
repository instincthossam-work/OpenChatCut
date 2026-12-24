// Verify the free local motion-video route: request validation, filter
// shape, and a real ffmpeg render probed back (codec/dims/duration).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpegBin, ffprobeBin } from '../media-binaries.ts';
import {
  MOTION_FPS, motionFilter, motionSequenceFilter, motionTotalSeconds,
  parseMotionVideoRequest, renderMotionSequence, renderMotionVideo,
} from './motion-video.ts';

// Validation: defaults + rejections (traversal, non-image, bad enums/range).
const ok = parseMotionVideoRequest({ src: '/media/uploads/hero.png' });
assert.deepEqual(ok, {
  src: '/media/uploads/hero.png',
  scenes: [{ src: '/media/uploads/hero.png', motion: 'zoom-in' }],
  audioSrc: undefined,
  durationSeconds: 5, motion: 'zoom-in', ratio: '9:16', totalSeconds: 5,
});
// Multi-scene + audio: per-scene motion override, crossfade math.
const seq = parseMotionVideoRequest({
  scenes: [
    { src: '/media/uploads/a.png' },
    { src: '/media/uploads/b.jpg', motion: 'pan-left' },
    { src: '/media/uploads/c.webp' },
  ],
  audioSrc: '/media/uploads/voice.mp3',
  durationSeconds: 4, motion: 'zoom-out', ratio: '16:9',
});
assert.equal(seq.scenes.length, 3);
assert.equal(seq.scenes[0].motion, 'zoom-out');
assert.equal(seq.scenes[1].motion, 'pan-left');
assert.equal(seq.totalSeconds, 11); // 3*4 - 2*0.5 crossfades
assert.equal(motionTotalSeconds(1, 7), 7);
for (const bad of [
  { src: '/media/uploads/../secret.png' },
  { src: 'https://example.com/x.png' },
  { src: '/media/uploads/clip.mp4' },
  { src: '/media/uploads/hero.png', durationSeconds: 0 },
  { src: '/media/uploads/hero.png', durationSeconds: 31 },
  { src: '/media/uploads/hero.png', motion: 'spin' },
  { src: '/media/uploads/hero.png', ratio: '4:3' },
  { scenes: [] },
  { scenes: Array.from({ length: 13 }, (_, i) => ({ src: `/media/uploads/s${i}.png` })) },
  { scenes: [{ src: '/media/uploads/a.png' }, { src: '/media/uploads/b.mp4' }] },
  { scenes: [{ src: '/media/uploads/a.png', motion: 'spin' }] },
  { src: '/media/uploads/hero.png', audioSrc: '/media/uploads/clip.mp4' },
  { src: '/media/uploads/hero.png', audioSrc: '/media/uploads/../secret.mp3' },
  { // 12 scenes x 30s blows the whole-clip cap
    scenes: Array.from({ length: 12 }, (_, i) => ({ src: `/media/uploads/s${i}.png` })),
    durationSeconds: 30,
  },
]) assert.throws(() => parseMotionVideoRequest(bad), undefined, JSON.stringify(bad));

// Filter: cover-crop headroom + zoompan at target size/fps.
const f = motionFilter('pan-left', '16:9', 4);
assert.ok(f.includes('scale=2560:1440') && f.includes('crop=2560:1440'));
assert.ok(f.includes(`d=${4 * MOTION_FPS}`) && f.includes('s=1280x720') && f.includes(`fps=${MOTION_FPS}`));

// Sequence filter: per-scene segments, xfade offsets, fitted audio.
const sf = motionSequenceFilter({
  motions: ['zoom-in', 'pan-left', 'zoom-out'], ratio: '9:16', perSceneSeconds: 4, hasAudio: true,
});
assert.ok(sf.includes('[0:v]') && sf.includes('[1:v]') && sf.includes('[2:v]'));
assert.ok(sf.includes('xfade=transition=fade:duration=0.5:offset=3.500'));
assert.ok(sf.includes('xfade=transition=fade:duration=0.5:offset=7.000'));
assert.ok(sf.includes('[3:a]') && sf.includes('atrim=0:11.000') && sf.includes('[aout]'));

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

  // Real sequence render: 3 stills x 2s with crossfades + a 1s tone that
  // must be padded to the 5s clip (6s of scenes - 2x0.5s fades).
  const stills = ['red', 'green', 'blue'].map((color, i) => {
    const p = join(dir, `scene${i}.png`);
    execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', `color=c=${color}:size=800x800`,
      '-frames:v', '1', p], { stdio: 'ignore' });
    return p;
  });
  const tone = join(dir, 'voice.wav');
  execFileSync(ffmpegBin(), ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', tone],
    { stdio: 'ignore' });
  const seqOut = join(dir, 'seq.mp4');
  await renderMotionSequence({
    scenes: [
      { inputPath: stills[0], motion: 'zoom-in' },
      { inputPath: stills[1], motion: 'pan-left' },
      { inputPath: stills[2], motion: 'zoom-out' },
    ],
    audioPath: tone, outputPath: seqOut, durationSeconds: 2, ratio: '9:16',
  });
  const seqProbe = JSON.parse(execFileSync(ffprobeBin(), [
    '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height',
    '-show_entries', 'format=duration', '-of', 'json', seqOut,
  ], { encoding: 'utf8' })) as {
    streams: { codec_type: string; codec_name: string; width?: number; height?: number }[];
    format: { duration: string };
  };
  const v = seqProbe.streams.find((s) => s.codec_type === 'video');
  const a = seqProbe.streams.find((s) => s.codec_type === 'audio');
  assert.ok(v && v.codec_name === 'h264' && v.width === 720 && v.height === 1280, JSON.stringify(v));
  assert.ok(a && a.codec_name === 'aac', JSON.stringify(a));
  const seqDur = Number(seqProbe.format.duration);
  assert.ok(seqDur > 4.8 && seqDur < 5.2, `sequence duration ${seqDur}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log('motion-video.verify: ok (validation, filters, real single + 3-scene crossfade render with padded aac audio)');
