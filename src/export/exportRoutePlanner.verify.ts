import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EN } from '../i18n/dict/en';
import type { BrowserExportInspection } from './browserExport';
import { chooseSupportedRoute, recordExportPerformance } from './exportRoutePlanner';
import type { ExportEngineInfo } from './exportWorkflowTypes';

const storageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const values = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  },
});

const software: ExportEngineInfo = {
  id: 'libx264',
  label: 'Software (libx264)',
  hardware: false,
  transport: 'server',
};
const hardware: ExportEngineInfo = {
  id: 'h264_videotoolbox',
  label: 'Apple VideoToolbox',
  hardware: true,
  transport: 'server',
};
const efficient: BrowserExportInspection = { status: 'supported', issues: [], powerEfficient: true };
const compatible: BrowserExportInspection = { status: 'supported', issues: [], powerEfficient: false };
const unsupported: BrowserExportInspection = { status: 'unsupported', issues: ['webgl'], reason: '包含 WebGL 转场' };

try {
  assert.equal(chooseSupportedRoute(unsupported, hardware).route, 'server');
  assert.equal(chooseSupportedRoute(efficient, software).route, 'browser');
  assert.equal(chooseSupportedRoute(compatible, hardware).route, 'server');
  // A canvas the local renderer cannot scale to the preset (its exact-scale
  // grid has nothing near it) goes to the browser even when hardware would
  // otherwise win; without a browser it still has to go to the server.
  const unrepresentable = chooseSupportedRoute(compatible, hardware, false);
  assert.equal(unrepresentable.route, 'browser');
  assert.equal(unrepresentable.reason, '本机渲染器无法将此画布精确缩放到所选分辨率');
  assert.equal(chooseSupportedRoute(unsupported, hardware, false).route, 'server');

  values.set('cc.exportPerformance.v1', JSON.stringify({
    'browser:webcodecs': { samples: 2, workPerMillisecond: 20 },
    'server:libx264': { samples: 2, workPerMillisecond: 40 },
  }));
  const measured = chooseSupportedRoute(efficient, software);
  assert.equal(measured.route, 'server');
  assert.equal(measured.reason, '历史实测显示本机渲染器更快');

  values.clear();
  recordExportPerformance(hardware, { width: 1920, height: 1080, frames: 30, elapsedMs: 1000 });
  const stored = JSON.parse(values.get('cc.exportPerformance.v1') ?? '{}') as Record<string, { samples: number }>;
  assert.equal(stored['server:h264_videotoolbox']?.samples, 1);

  // The export dialog shows t(engine.label); every Chinese engine label the
  // planner can emit (including the server-only ProRes engine) needs English.
  const plannerSource = readFileSync(new URL('./exportRoutePlanner.ts', import.meta.url), 'utf8');
  const engineLabels = [...plannerSource.matchAll(/label:[^\n]*/g)]
    .flatMap((line) => [...line[0].matchAll(/'([^']*[\u3400-\u9fff][^']*)'/g)].map((match) => match[1]));
  assert.ok(engineLabels.includes('ProRes 422 HQ · 本机母带'), 'the ProRes engine label must be scanned');
  for (const label of engineLabels) assert.ok(label in EN, `English dictionary is missing export engine label: ${label}`);
  console.log('export route planner verification passed');
} finally {
  if (storageDescriptor) Object.defineProperty(globalThis, 'localStorage', storageDescriptor);
  else Reflect.deleteProperty(globalThis, 'localStorage');
}
