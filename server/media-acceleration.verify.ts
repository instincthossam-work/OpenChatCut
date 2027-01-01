import assert from 'node:assert/strict';
import {
  h264EncoderAttempts,
  h264EncoderFallbackReason,
  h264EncoderProfile,
  h264EncodingArgs,
  h264FilterChain,
  h264GlobalArgs,
  h264HardwareCandidates,
  h264ProbeArgs,
  hwDecodeArgs,
  isHardwareH264Encoder,
  resolveH264TargetBitrate,
  resolveHardwareEncodingEnv,
  resolveHwDecodeArgs,
  resolveVaapiDevice,
  selectWorkingH264Encoder,
  shouldFallbackH264Encoder,
  type H264Encoder,
} from './media-acceleration.ts';
import { ffmpegThreadArgs } from './media-process.ts';
import { execFile } from 'node:child_process';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { ffmpegBin } from './media-binaries.ts';
import { encodeTranscodedVideo } from './media-normalization.ts';

const run = promisify(execFile);

assert.deepEqual(h264HardwareCandidates('darwin'), ['h264_videotoolbox']);
assert.deepEqual(h264HardwareCandidates('win32'), ['h264_nvenc', 'h264_qsv', 'h264_amf']);
assert.deepEqual(h264HardwareCandidates('linux'), ['h264_nvenc', 'h264_qsv', 'h264_vaapi']);
assert.equal(isHardwareH264Encoder('h264_videotoolbox'), true);
assert.equal(isHardwareH264Encoder('libx264'), false);
assert.equal(isHardwareH264Encoder('h264_vaapi'), true);
assert.deepEqual(h264EncoderAttempts('h264_nvenc'), ['h264_nvenc', 'libx264']);
assert.deepEqual(h264EncoderAttempts('libx264'), ['libx264']);
assert.deepEqual(hwDecodeArgs('libx264'), [], 'software encoding must keep decoded frames in system memory');

assert.equal(
  h264EncoderFallbackReason('h264_nvenc', new Error('/private/path: No NVENC capable devices found')),
  'h264_nvenc: device-unavailable',
);
assert.equal(
  shouldFallbackH264Encoder('h264_nvenc', new Error('No NVENC capable devices found')),
  true,
);
assert.equal(shouldFallbackH264Encoder('h264_nvenc', new Error('asset returned HTTP 404')), false);
assert.equal(shouldFallbackH264Encoder('h264_nvenc', new DOMException('cancelled', 'AbortError')), false);
assert.equal(resolveVaapiDevice('/dev/dri/renderD129'), '/dev/dri/renderD129');
if (process.platform === 'linux') {
  const { existsSync } = await import('node:fs');
  if (!existsSync(resolveVaapiDevice())) {
    assert.deepEqual(
      await resolveHwDecodeArgs(ffmpegBin(), undefined),
      [],
      'VAAPI compiled in but no render node: decode must fall back to software',
    );
  }
}
assert.equal(resolveVaapiDevice('../../tmp/fake-device'), '/dev/dri/renderD128');
assert.deepEqual(h264GlobalArgs('h264_vaapi', '/dev/dri/renderD130'), [
  '-vaapi_device', '/dev/dri/renderD130',
]);
assert.equal(
  h264FilterChain('h264_vaapi', ['fps=30']),
  'fps=30,format=nv12,hwupload',
);
const vaapiProbe = h264ProbeArgs('h264_vaapi', '/dev/dri/renderD130');
assert.equal(vaapiProbe[vaapiProbe.indexOf('-f') + 1], 'rawvideo');
assert.equal(vaapiProbe[vaapiProbe.indexOf('-i') + 1], 'pipe:0');
assert.equal(vaapiProbe[vaapiProbe.indexOf('-frames:v') + 1], '1');
assert.ok(vaapiProbe.indexOf('-vaapi_device') < vaapiProbe.indexOf('-i'));
assert.equal(vaapiProbe[vaapiProbe.indexOf('-c:v') + 1], 'h264_vaapi');

const probeAttempts: H264Encoder[] = [];
const selected = await selectWorkingH264Encoder(
  h264HardwareCandidates('linux'),
  async (encoder) => {
    probeAttempts.push(encoder);
    return encoder === 'h264_qsv';
  },
);
assert.equal(selected, 'h264_qsv');
assert.deepEqual(probeAttempts, ['h264_nvenc', 'h264_qsv']);
assert.equal(
  await selectWorkingH264Encoder(['h264_nvenc', 'h264_qsv'], async () => false),
  'libx264',
);
assert.deepEqual(h264EncoderProfile('h264_qsv'), {
  id: 'h264_qsv',
  label: 'Intel Quick Sync Video',
  hardware: true,
  transport: 'server',
});

assert.deepEqual(h264EncodingArgs({ encoder: 'libx264' }), [
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', ...ffmpegThreadArgs(),
  '-preset', 'medium', '-crf', '18',
]);
assert.deepEqual(h264EncodingArgs({ encoder: 'h264_qsv', targetBitrate: 8_000_000 }), [
  '-c:v', 'h264_qsv', '-pix_fmt', 'nv12', '-b:v', '8000000',
]);
assert.deepEqual(h264EncodingArgs({
  encoder: 'h264_videotoolbox',
  targetBitrate: 8_000_000,
  maxBitrate: 8_000_000,
  bufferSize: 16_000_000,
}), [
  '-c:v', 'h264_videotoolbox', '-pix_fmt', 'yuv420p',
  '-b:v', '8000000', '-maxrate', '8000000', '-bufsize', '16000000',
]);
assert.deepEqual(h264EncodingArgs({
  encoder: 'h264_vaapi',
  targetBitrate: 8_000_000,
}), [
  '-c:v', 'h264_vaapi', '-pix_fmt', 'vaapi', '-b:v', '8000000',
]);
assert.deepEqual(h264EncodingArgs({
  encoder: 'h264_nvenc',
  targetBitrate: 8_000_000,
  hardwareQuality: 23,
  qualityMode: 'cqp',
}), [
  '-c:v', 'h264_nvenc', '-pix_fmt', 'yuv420p',
  '-rc_mode', 'CQP', '-global_quality', '23',
]);
assert.deepEqual(h264EncodingArgs({
  encoder: 'h264_nvenc',
  targetBitrate: 8_000_000,
  hardwareQuality: 23,
  qualityMode: 'legacy-qp',
}), [
  '-c:v', 'h264_nvenc', '-pix_fmt', 'yuv420p',
  '-rc', 'constqp', '-qp', '23',
]);
assert.equal(resolveH264TargetBitrate({ width: 854, height: 480, fps: 30 }), 4_000_000);
assert.equal(resolveH264TargetBitrate({ width: 1920, height: 1080, fps: 30 }), 10_000_000);
assert.equal(resolveH264TargetBitrate({ width: 1920, height: 1080, fps: 60 }), 20_000_000);
assert.equal(resolveH264TargetBitrate({ width: 3840, height: 2160, fps: 60 }), 60_000_000);

// A bare `-hwaccel qsv` hands the software scale/fps filters QSV surfaces.
assert.notDeepEqual(hwDecodeArgs('h264_qsv'), ['-hwaccel', 'qsv'], 'QSV decodes into system memory');

// ── Import normalization: a failing QSV encoder retries libx264 with software decode ──
{
  const root = await mkdtemp(join(tmpdir(), 'openchatcut-qsv-retry-'));
  try {
    const ffmpeg = ffmpegBin();
    const input = join(root, 'in.mp4');
    const output = join(root, 'out.mp4');
    await run(ffmpeg, ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=15:duration=0.4',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', input]);
    const attempts: string[][] = [];
    await encodeTranscodedVideo(
      ffmpeg,
      ['-i', input, '-map', '0:v:0', '-an'],
      [],
      ['-movflags', '+faststart', output],
      { targetW: 160, targetH: 90, targetBitrate: 1_500_000, targetFps: 15, convertToCfr: false },
      output,
      undefined,
      {
        resolveEncoder: async () => 'h264_qsv',
        // The hardware attempt decodes on the GPU the way the old QSV path did.
        resolveDecodeArgs: async (_ffmpeg, encoder) => (
          encoder === 'h264_qsv' ? ['-hwaccel', 'qsv'] : hwDecodeArgs(encoder)
        ),
        probeQualityMode: async () => 'cqp',
        run: async (cmd, args) => {
          attempts.push(args);
          if (args.includes('h264_qsv')) throw new Error(`${cmd} exit 1: Error initializing output stream: h264_qsv unsupported`);
          await run(cmd, args);
        },
      },
    );
    assert.equal(attempts.length, 2, 'QSV failure retries once with libx264');
    assert.ok(attempts[0]!.includes('-hwaccel'), 'the hardware attempt keeps its decoder');
    assert.equal(attempts[1]![attempts[1]!.indexOf('-c:v') + 1], 'libx264');
    assert.equal(attempts[1]!.includes('-hwaccel'), false, 'the libx264 retry decodes into system memory');
    assert.ok((await stat(output)).size > 0, 'the libx264 retry writes a real file with the bundled ffmpeg');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
// ── Hardware-encoding env resolution (server:check source of truth) ──
// Must mirror runtime exactly: disable = 1/true/yes with NO trim,
// forced encoder trims + known names only, VAAPI device trims + pattern.
{
  const unset = resolveHardwareEncodingEnv({});
  assert.equal(unset.disable.state, 'unset');
  assert.equal(unset.disable.disabled, false);
  assert.equal(unset.encoder.state, 'unset');
  assert.equal(unset.encoder.effective, undefined);
  assert.equal(unset.vaapiDevice.state, 'unset');
  assert.equal(unset.vaapiDevice.effective, '/dev/dri/renderD128');
  assert.equal(unset.forcedEncoderIgnored, false);

  for (const value of ['1', 'true', 'TRUE', 'yes']) {
    const resolved = resolveHardwareEncodingEnv({ OPENCHATCUT_DISABLE_HARDWARE_ENCODING: value });
    assert.equal(resolved.disable.state, 'valid', `disable=${value} is valid`);
    assert.equal(resolved.disable.disabled, true);
  }
  for (const value of ['on', 'enabled', '0', 'false', ' 1', '1 ']) {
    const resolved = resolveHardwareEncodingEnv({ OPENCHATCUT_DISABLE_HARDWARE_ENCODING: value });
    assert.equal(resolved.disable.state, 'invalid', `disable=${JSON.stringify(value)} is ignored`);
    assert.equal(resolved.disable.disabled, false);
  }
  assert.equal(
    resolveHardwareEncodingEnv({ OPENCHATCUT_DISABLE_HARDWARE_ENCODING: '' }).disable.state,
    'unset',
    'empty disable value is unset',
  );

  const forced = resolveHardwareEncodingEnv({ OPENCHATCUT_H264_ENCODER: ' h264_vaapi ' });
  assert.equal(forced.encoder.state, 'valid');
  assert.equal(forced.encoder.effective, 'h264_vaapi');
  for (const value of ['bogus', 'H264_NVENC', 'nvenc']) {
    const resolved = resolveHardwareEncodingEnv({ OPENCHATCUT_H264_ENCODER: value });
    assert.equal(resolved.encoder.state, 'invalid', `encoder=${value} is ignored`);
    assert.equal(resolved.encoder.effective, undefined);
  }

  const vaapi = resolveHardwareEncodingEnv({ OPENCHATCUT_VAAPI_DEVICE: ' /dev/dri/renderD131 ' });
  assert.equal(vaapi.vaapiDevice.state, 'valid');
  assert.equal(vaapi.vaapiDevice.effective, '/dev/dri/renderD131');
  const vaapiBad = resolveHardwareEncodingEnv({ OPENCHATCUT_VAAPI_DEVICE: '/dev/dri/card0' });
  assert.equal(vaapiBad.vaapiDevice.state, 'invalid');
  assert.equal(vaapiBad.vaapiDevice.effective, '/dev/dri/renderD128');
  assert.equal(vaapiBad.vaapiDevice.defaultValue, '/dev/dri/renderD128');

  assert.equal(resolveHardwareEncodingEnv({
    OPENCHATCUT_DISABLE_HARDWARE_ENCODING: '1',
    OPENCHATCUT_H264_ENCODER: 'h264_nvenc',
  }).forcedEncoderIgnored, true, 'disable wins over a forced hardware encoder');
  assert.equal(resolveHardwareEncodingEnv({
    OPENCHATCUT_DISABLE_HARDWARE_ENCODING: '1',
    OPENCHATCUT_H264_ENCODER: 'libx264',
  }).forcedEncoderIgnored, false, 'forced libx264 agrees with disable');
}
console.log('media acceleration verification passed');
