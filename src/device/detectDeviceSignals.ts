// Browser-side probing for computeDeviceTier(). Everything is best effort and
// bounded: a missing API, a lost WebGL context or a slow WebGPU adapter request
// leaves that signal undefined instead of blocking the editor.
import type { DesktopHardwareCapabilities } from '../../shared/desktop-inference';
import type { DeviceSignals } from './deviceTier';

const PROBE_TIMEOUT_MS = 2_500;

function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => { timer = setTimeout(() => resolve(fallback), PROBE_TIMEOUT_MS); });
  return Promise.race([promise.catch(() => fallback), timeout]).finally(() => clearTimeout(timer));
}

function webglRenderer(): string | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return 'software (no WebGL)';
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer: unknown = debug
      ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return typeof renderer === 'string' ? renderer : undefined;
  } catch {
    return undefined;
  }
}

interface NavigatorGpu {
  requestAdapter(): Promise<unknown>;
}

async function webgpuAvailable(): Promise<boolean | undefined> {
  const gpu = (globalThis.navigator as (Navigator & { gpu?: NavigatorGpu }) | undefined)?.gpu;
  if (!gpu) return false;
  return withTimeout(gpu.requestAdapter().then((adapter) => adapter != null), undefined);
}

async function desktopHardware(): Promise<DesktopHardwareCapabilities | undefined> {
  const inference = typeof window === 'undefined' ? undefined : window.openChatCutDesktop?.inference;
  if (!inference) return undefined;
  return withTimeout(inference.getCapabilities().then((capabilities) => capabilities.hardware), undefined);
}

export async function detectDeviceSignals(): Promise<DeviceSignals> {
  const nav = globalThis.navigator as (Navigator & { deviceMemory?: number }) | undefined;
  const renderer = webglRenderer();
  const [webgpu, desktop] = await Promise.all([webgpuAvailable(), desktopHardware()]);
  return {
    ...(nav?.hardwareConcurrency ? { logicalCores: nav.hardwareConcurrency } : {}),
    ...(typeof nav?.deviceMemory === 'number' ? { deviceMemoryGb: nav.deviceMemory } : {}),
    ...(renderer ? { webglRenderer: renderer } : {}),
    ...(webgpu === undefined ? {} : { webgpu }),
    ...(desktop ? { desktop } : {}),
  };
}
