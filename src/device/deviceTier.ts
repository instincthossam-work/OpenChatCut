// Device capability tier for the editor (pure: no navigator/DOM access here;
// browser probing lives in detectDeviceSignals.ts).
//
// Classification pattern adapted from openreel-video
// packages/core/src/device/device-capabilities.ts (MIT License, Copyright (c)
// 2024-2026 Augustus Otu and Contributors, https://github.com/Augani/openreel-video): per-axis CPU / memory / GPU tiers,
// a renderer-string GPU classifier and a GPU-weighted overall score. Changes
// here: three named tiers (low/medium/high), Intel HD/UHD graphics and 8 GB
// machines are low (the editor's reference weak laptop is an i7-7820HQ with
// 8 GB RAM and Intel HD 630), WebGPU availability is a signal, and the desktop
// shell's hardware profile (desktop/native-hardware-profile.ts, same
// DesktopHardwareCapabilities and GPU vendor ids) wins over browser heuristics.
import type {
  DesktopGpuDevice,
  DesktopHardwareCapabilities,
} from '../../shared/desktop-inference';

export type DeviceTier = 'low' | 'medium' | 'high';

export const DEVICE_TIERS: readonly DeviceTier[] = ['low', 'medium', 'high'];

export interface DeviceSignals {
  /** navigator.hardwareConcurrency */
  readonly logicalCores?: number;
  /** navigator.deviceMemory in GB (Chromium reports at most 8). */
  readonly deviceMemoryGb?: number;
  /** UNMASKED_RENDERER_WEBGL, e.g. "ANGLE (Intel, Intel(R) HD Graphics 630 Direct3D11 ...)". */
  readonly webglRenderer?: string;
  /** navigator.gpu returned an adapter. undefined = not probed. */
  readonly webgpu?: boolean;
  /** Hardware profile from the desktop shell, when running inside it. */
  readonly desktop?: DesktopHardwareCapabilities;
}

export interface DeviceTierResult {
  readonly tier: DeviceTier;
  readonly cpu: DeviceTier;
  readonly memory: DeviceTier;
  readonly gpu: DeviceTier;
  readonly source: 'desktop' | 'browser';
  /** Short machine-readable facts behind the tier (shown in Settings). */
  readonly gpuName: string;
  readonly logicalCores: number | null;
  readonly memoryGb: number | null;
}

const GIB = 1024 ** 3;
const RANK: Record<DeviceTier, number> = { low: 1, medium: 2, high: 3 };

export function isDeviceTier(value: unknown): value is DeviceTier {
  return value === 'low' || value === 'medium' || value === 'high';
}

export function cpuTier(logicalCores: number | undefined): DeviceTier {
  if (!logicalCores || !Number.isFinite(logicalCores)) return 'medium';
  if (logicalCores >= 12) return 'high';
  if (logicalCores >= 6) return 'medium';
  return 'low';
}

/**
 * Memory in GB. An "8 GB" machine reports 7.4–8 GB usable, and that is the
 * budget the desktop inference residency is sized against, so <= 8.5 is low.
 */
export function memoryTier(memoryGb: number | undefined): DeviceTier {
  if (!memoryGb || !Number.isFinite(memoryGb)) return 'medium';
  if (memoryGb <= 8.5) return 'low';
  if (memoryGb <= 16.5) return 'medium';
  return 'high';
}

/** navigator.deviceMemory is bucketed and capped at 8: 8 only means ">= 8". */
export function browserMemoryTier(deviceMemoryGb: number | undefined): DeviceTier {
  if (!deviceMemoryGb || !Number.isFinite(deviceMemoryGb)) return 'medium';
  return deviceMemoryGb < 8 ? 'low' : 'medium';
}

const SOFTWARE_RENDERERS = ['swiftshader', 'llvmpipe', 'softpipe', 'software', 'microsoft basic render'];
const HIGH_GPU = ['rtx', 'radeon rx 6', 'radeon rx 7', 'radeon rx 9', 'intel arc', 'quadro rtx'];
const MEDIUM_GPU = ['gtx', 'radeon rx', 'radeon pro', 'quadro', 'iris', 'radeon graphics'];

/** Classify a GPU from its renderer / device string (WebGL or desktop GPU description). */
export function gpuTierFromRenderer(renderer: string | undefined): DeviceTier | null {
  // "Intel(R) Arc(TM) A770" -> "intel arc a770"
  const r = (renderer ?? '').toLowerCase().replace(/\((?:r|tm)\)/g, '').replace(/\s+/g, ' ').trim();
  if (!r || r === 'unknown') return null;
  if (SOFTWARE_RENDERERS.some((pattern) => r.includes(pattern))) return 'low';
  // Apple Silicon: M1 base = medium, M1 Pro/Max/Ultra and M2+ = high.
  const appleSilicon = /apple m(\d+)/.exec(r);
  if (appleSilicon) {
    if (Number(appleSilicon[1]) >= 2) return 'high';
    return /pro|max|ultra/.test(r) ? 'high' : 'medium';
  }
  if (HIGH_GPU.some((pattern) => r.includes(pattern))) return 'high';
  // Intel HD / UHD integrated graphics (HD 630, UHD 620, ...) are the weak-laptop case.
  if (/intel.*\b(u?hd)\b/.test(r) || /\b(u?hd) graphics\b/.test(r)) return 'low';
  if (MEDIUM_GPU.some((pattern) => r.includes(pattern))) return 'medium';
  if (r.includes('nvidia') || r.includes('geforce') || r.includes('radeon') || r.includes('amd')) return 'medium';
  if (r.includes('intel')) return 'low';
  return null;
}

function desktopGpuTier(gpu: DesktopGpuDevice): DeviceTier {
  const fromName = gpuTierFromRenderer(gpu.description);
  if (fromName) return fromName;
  if (gpu.vendor === 'microsoft' || gpu.vendor === 'intel') return 'low';
  return 'medium';
}

function pickDesktopGpu(gpus: readonly DesktopGpuDevice[]): DesktopGpuDevice | null {
  const active = gpus.find((gpu) => gpu.active);
  if (active) return active;
  return gpus.toSorted((a, b) => RANK[desktopGpuTier(b)] - RANK[desktopGpuTier(a)])[0] ?? null;
}

function gpuAxis(signals: DeviceSignals): { tier: DeviceTier; name: string } {
  const desktop = signals.desktop;
  if (desktop && !desktop.hardwareAcceleration) return { tier: 'low', name: 'software rendering' };
  const desktopGpu = desktop ? pickDesktopGpu(desktop.gpus) : null;
  let tier: DeviceTier;
  let name: string;
  if (desktopGpu) {
    tier = desktopGpuTier(desktopGpu);
    name = desktopGpu.description ?? desktopGpu.vendor;
  } else {
    tier = gpuTierFromRenderer(signals.webglRenderer) ?? 'medium';
    name = rendererName(signals.webglRenderer);
  }
  // A "high" GPU that cannot give the browser a WebGPU adapter is not driving
  // the editor's GPU paths at full speed (blocklisted driver, remote session).
  if (tier === 'high' && signals.webgpu === false) tier = 'medium';
  return { tier, name };
}

/** "ANGLE (Intel, Intel(R) HD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)" -> "Intel(R) HD Graphics 630". */
export function rendererName(renderer: string | undefined): string {
  const raw = (renderer ?? '').trim();
  if (!raw) return '';
  const angle = /^ANGLE \((.*)\)$/.exec(raw);
  const parts = angle ? angle[1]!.split(',').map((part) => part.trim()) : [raw];
  const name = (parts.length > 1 ? parts[1]! : parts[0]!)
    .replace(/\s+Direct3D.*$/i, '')
    .replace(/\s+\(0x[0-9a-f]+\)/i, '')
    .trim();
  return name.slice(0, 120);
}

export function computeDeviceTier(signals: DeviceSignals): DeviceTierResult {
  const desktop = signals.desktop;
  const logicalCores = desktop?.cpu.logicalCores ?? signals.logicalCores;
  const memoryGb = desktop && desktop.cpu.totalMemoryBytes > 0
    ? desktop.cpu.totalMemoryBytes / GIB
    : signals.deviceMemoryGb;
  const cpu = cpuTier(logicalCores);
  const memory = desktop && desktop.cpu.totalMemoryBytes > 0
    ? memoryTier(memoryGb)
    : browserMemoryTier(signals.deviceMemoryGb);
  const gpu = gpuAxis(signals);
  return {
    tier: overallTier(cpu, memory, gpu.tier),
    cpu,
    memory,
    gpu: gpu.tier,
    source: desktop ? 'desktop' : 'browser',
    gpuName: gpu.name,
    logicalCores: logicalCores && Number.isFinite(logicalCores) ? logicalCores : null,
    memoryGb: memoryGb && Number.isFinite(memoryGb) ? Math.round(memoryGb * 10) / 10 : null,
  };
}

/**
 * A weak GPU or a small memory budget dominates video preview, so either one
 * makes the device low. Otherwise a GPU-weighted average (openreel's 1.5x).
 */
export function overallTier(cpu: DeviceTier, memory: DeviceTier, gpu: DeviceTier): DeviceTier {
  if (gpu === 'low' || memory === 'low') return 'low';
  const score = (RANK[cpu] + RANK[memory] + RANK[gpu] * 1.5) / 3.5;
  if (score >= 2.5) return 'high';
  if (score >= 1.5) return 'medium';
  return 'low';
}
