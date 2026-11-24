// Device tier classification (pure). Reference weak laptop: i7-7820HQ (8 threads),
// 8 GB RAM (7.86 GiB reported), Intel HD Graphics 630, Windows.
import assert from 'node:assert/strict';
import { cpus, totalmem } from 'node:os';
import type { DesktopHardwareCapabilities } from '../../shared/desktop-inference';
import { normalizeDesktopHardwareProfile } from '../../desktop/native-hardware-profile';
import {
  computeDeviceTier,
  gpuTierFromRenderer,
  memoryTier,
  overallTier,
  rendererName,
} from './deviceTier';

const HD630_ANGLE = 'ANGLE (Intel, Intel(R) HD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)';
const GIB = 1024 ** 3;

// GPU strings.
assert.equal(gpuTierFromRenderer(HD630_ANGLE), 'low', 'Intel HD is low');
assert.equal(gpuTierFromRenderer('ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'low', 'Intel UHD is low');
assert.equal(gpuTierFromRenderer('Intel(R) HD Graphics 630'), 'low', 'desktop device string');
assert.equal(gpuTierFromRenderer('ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'medium');
assert.equal(gpuTierFromRenderer('ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'high');
assert.equal(gpuTierFromRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'high');
assert.equal(gpuTierFromRenderer('ANGLE (NVIDIA, NVIDIA GeForce GTX 1050 Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'medium');
assert.equal(gpuTierFromRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'), 'low');
assert.equal(gpuTierFromRenderer('Apple M1'), 'medium');
assert.equal(gpuTierFromRenderer('Apple M1 Pro'), 'high');
assert.equal(gpuTierFromRenderer('Apple M3'), 'high');
assert.equal(gpuTierFromRenderer(''), null, 'unknown renderer is not guessed');
assert.equal(rendererName(HD630_ANGLE), 'Intel(R) HD Graphics 630');

// Memory: an "8 GB" machine (7.4-8 GiB usable) is low.
assert.equal(memoryTier(7.86), 'low');
assert.equal(memoryTier(15.9), 'medium');
assert.equal(memoryTier(31.9), 'high');

// Overall: weak GPU or memory dominates; otherwise GPU-weighted average.
assert.equal(overallTier('high', 'high', 'low'), 'low');
assert.equal(overallTier('high', 'low', 'high'), 'low');
assert.equal(overallTier('medium', 'medium', 'medium'), 'medium');
assert.equal(overallTier('high', 'high', 'high'), 'high');
assert.equal(overallTier('medium', 'high', 'high'), 'high');

// Reference laptop in the browser: Chromium caps deviceMemory at 8, the GPU decides.
const browserLaptop = computeDeviceTier({
  logicalCores: 8, deviceMemoryGb: 8, webglRenderer: HD630_ANGLE, webgpu: true,
});
assert.equal(browserLaptop.tier, 'low');
assert.equal(browserLaptop.gpu, 'low');
assert.equal(browserLaptop.source, 'browser');
assert.equal(browserLaptop.gpuName, 'Intel(R) HD Graphics 630');

// Reference laptop inside the desktop app: the shell's real profile wins.
const laptopProfile = normalizeDesktopHardwareProfile({
  gpuDevice: [{ active: true, vendorId: 0x8086, deviceId: 0x591b, deviceString: 'Intel(R) HD Graphics 630' }],
}, {
  platform: 'win32', arch: 'x64', cpuModel: 'Intel(R) Core(TM) i7-7820HQ CPU @ 2.90GHz',
  logicalCores: 8, totalMemoryBytes: Math.round(7.86 * GIB), hardwareAcceleration: true, graphicsFeatures: {},
});
const desktopLaptop = computeDeviceTier({ desktop: laptopProfile, webglRenderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4090)' });
assert.deepEqual(
  { tier: desktopLaptop.tier, cpu: desktopLaptop.cpu, memory: desktopLaptop.memory, gpu: desktopLaptop.gpu, source: desktopLaptop.source },
  { tier: 'low', cpu: 'medium', memory: 'low', gpu: 'low', source: 'desktop' },
  'desktop profile overrides browser heuristics',
);
assert.equal(desktopLaptop.memoryGb, 7.9);
// Without a device string, the Intel vendor id alone still classifies the GPU.
const vendorOnly: DesktopHardwareCapabilities = {
  ...laptopProfile,
  cpu: { ...laptopProfile.cpu, totalMemoryBytes: 32 * GIB, logicalCores: 16 },
  gpus: [{ active: true, vendor: 'intel', vendorId: 0x8086 }],
};
assert.equal(computeDeviceTier({ desktop: vendorOnly }).gpu, 'low');
assert.equal(computeDeviceTier({ desktop: { ...vendorOnly, hardwareAcceleration: false } }).tier, 'low', 'software rendering is low');

// A workstation.
const workstation = computeDeviceTier({
  desktop: {
    ...vendorOnly,
    gpus: [
      { active: false, vendor: 'intel', vendorId: 0x8086, description: 'Intel(R) UHD Graphics 770' },
      { active: true, vendor: 'nvidia', vendorId: 0x10de, description: 'NVIDIA GeForce RTX 4070' },
    ],
  },
});
assert.equal(workstation.tier, 'high');
// A high GPU without a WebGPU adapter is demoted to medium.
assert.equal(computeDeviceTier({ logicalCores: 16, deviceMemoryGb: 8, webglRenderer: 'NVIDIA GeForce RTX 4070', webgpu: false }).gpu, 'medium');
// Nothing known: medium (today's defaults), never low by accident.
assert.equal(computeDeviceTier({}).tier, 'medium');

// This machine, as the desktop shell would profile it (informational; no assertion
// because verifies run on other hosts too).
const host = computeDeviceTier({
  desktop: normalizeDesktopHardwareProfile({}, {
    platform: process.platform, arch: process.arch, cpuModel: cpus()[0]?.model ?? process.arch,
    logicalCores: cpus().length, totalMemoryBytes: totalmem(), hardwareAcceleration: true, graphicsFeatures: {},
  }),
});
console.log(`deviceTier.verify: this host (CPU/RAM only, no GPU probe) -> cpu=${host.cpu} memory=${host.memory} tier=${host.tier}`);
console.log('deviceTier.verify: tier classification passed');
