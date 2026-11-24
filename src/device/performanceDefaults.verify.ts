// Tier defaults are applied as DEFAULTS only: user overrides always win, reset
// drops them, and the consumers (preview proxy query, waveform density,
// background concurrency) follow the effective settings.
import assert from 'node:assert/strict';
import type { ClipPreview } from '../media/clipPreview';

const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => { memory.set(key, String(value)); },
    removeItem: (key: string) => { memory.delete(key); },
  },
});

const defaults = await import('./performanceDefaults');
const store = await import('./performanceStore');
const { previewProxyQuery } = await import('../media/previewMedia');
const { peaksPath } = await import('../media/clipPreview');
const { analyzeLoudnessBatch } = await import('../audio/loudness');

const { RECOMMENDED_PERFORMANCE, resolvePerformanceSettings, sanitizePerformanceOverrides, waveformColumns } = defaults;

// Per-tier recommendations.
assert.deepEqual(RECOMMENDED_PERFORMANCE.low, { previewProxyProfile: 'lite', timelineDetail: 'low', backgroundConcurrency: 1 });
assert.deepEqual(RECOMMENDED_PERFORMANCE.medium, { previewProxyProfile: 'standard', timelineDetail: 'standard', backgroundConcurrency: 2 });
assert.deepEqual(RECOMMENDED_PERFORMANCE.high, { previewProxyProfile: 'standard', timelineDetail: 'standard', backgroundConcurrency: 3 });

// User overrides win over every tier; malformed overrides are ignored.
assert.deepEqual(
  resolvePerformanceSettings('low', { previewProxyProfile: 'standard', backgroundConcurrency: 3 }),
  { previewProxyProfile: 'standard', timelineDetail: 'low', backgroundConcurrency: 3 },
);
assert.deepEqual(resolvePerformanceSettings('high', { timelineDetail: 'low' }).timelineDetail, 'low');
assert.deepEqual(sanitizePerformanceOverrides({ previewProxyProfile: 'ultra', backgroundConcurrency: 99, timelineDetail: 'low' }), { timelineDetail: 'low' });
assert.deepEqual(sanitizePerformanceOverrides('nope'), {});

// Waveform density: standard keeps the historical 1 bar / 2 px (cap 2000); low halves it.
assert.equal(waveformColumns(800), 400);
assert.equal(waveformColumns(800, 'low'), 200);
assert.equal(waveformColumns(100_000), 2000);
assert.equal(waveformColumns(100_000, 'low'), 600);
const preview: ClipPreview = {
  peaks: Array.from({ length: 1000 }, (_, index) => (index % 10) / 10), peaksPerSecond: 100, durationMs: 10_000,
  stripUrl: null, waveformStatus: 'ready', filmstripStatus: 'not-requested',
};
const geometry = { widthPx: 800, height: 20, fps: 30, srcInFrame: 0, durationInFrames: 300, playbackRate: 1 };
const bars = (path: string) => path.split('M').filter(Boolean).length;
assert.equal(bars(peaksPath(preview, geometry)), 400, 'default (no detail) is unchanged');
assert.equal(bars(peaksPath(preview, { ...geometry, detail: 'low' })), 200);

// Preview proxy query: only `lite` adds the profile parameter.
assert.equal(previewProxyQuery('/media/uploads/a b.mp4', false, 'standard'), 'src=%2Fmedia%2Fuploads%2Fa%20b.mp4');
assert.equal(previewProxyQuery('/media/uploads/a.mp4', true, 'lite'), 'src=%2Fmedia%2Fuploads%2Fa.mp4&force=1&profile=lite');

// Store: nothing detected yet -> medium (today's behaviour).
assert.equal(store.getPerformanceSnapshot().tier, 'medium');
assert.equal(store.getPerformanceSettings().backgroundConcurrency, 2);

// Detection on the reference weak laptop (browser signals) -> low defaults, cached.
let notified = 0;
const unsubscribe = store.subscribePerformance(() => { notified += 1; });
await store.ensureDeviceTierDetected(async () => ({
  logicalCores: 8, deviceMemoryGb: 8,
  webglRenderer: 'ANGLE (Intel, Intel(R) HD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)',
}));
assert.equal(store.getPerformanceSnapshot().tier, 'low');
assert.deepEqual(store.getPerformanceSettings(), RECOMMENDED_PERFORMANCE.low);
assert.ok(notified >= 1, 'subscribers hear about the detected tier');
assert.ok(memory.get('cc.deviceTier.v1')?.includes('"tier":"low"'), 'tier is cached for the next session');
let detectCalls = 0;
await store.ensureDeviceTierDetected(async () => { detectCalls += 1; return {}; });
assert.equal(detectCalls, 0, 'detection runs once per session');

// Consumers follow the effective settings.
let active = 0;
let peak = 0;
const analyze = async () => {
  peak = Math.max(peak, ++active);
  await new Promise((resolve) => setTimeout(resolve, 2));
  active -= 1;
  return -23;
};
await analyzeLoudnessBatch(['a', 'b', 'c', 'd'], analyze);
assert.equal(peak, 1, 'low tier decodes one source at a time');

// The user pins a value: it wins over the tier and survives a reload.
store.setPerformanceOverride('backgroundConcurrency', 4);
store.setPerformanceOverride('previewProxyProfile', 'standard');
assert.equal(store.getPerformanceSettings().backgroundConcurrency, 4);
assert.equal(store.getPerformanceSettings().previewProxyProfile, 'standard');
assert.equal(store.getPerformanceSettings().timelineDetail, 'low', 'untouched settings keep the tier default');
store.resetPerformanceStoreForTest();
assert.equal(store.getPerformanceSnapshot().tier, 'low', 'cached tier is used before re-detection');
assert.equal(store.getPerformanceSettings().backgroundConcurrency, 4, 'override persisted');
// A re-detected tier never replaces the user's value.
await store.ensureDeviceTierDetected(async () => ({ logicalCores: 16, webglRenderer: 'NVIDIA GeForce RTX 4070', webgpu: true }));
assert.equal(store.getPerformanceSnapshot().tier, 'high');
assert.equal(store.getPerformanceSettings().previewProxyProfile, 'standard');
assert.equal(store.getPerformanceSettings().backgroundConcurrency, 4, 'high tier recommends 3, the pinned 4 wins');
peak = 0;
await analyzeLoudnessBatch(['a', 'b', 'c', 'd'], analyze);
assert.equal(peak, 4, 'pinned concurrency is honoured');

// Following the recommendation again for one key, then a full reset.
store.setPerformanceOverride('backgroundConcurrency', undefined);
assert.equal(store.getPerformanceSettings().backgroundConcurrency, 3);
store.resetPerformanceToRecommended();
assert.deepEqual(store.getPerformanceSnapshot().overrides, {});
assert.equal(memory.has('cc.performance.v1'), false, 'reset clears the stored overrides');
assert.deepEqual(store.getPerformanceSettings(), RECOMMENDED_PERFORMANCE.high);
unsubscribe();

// Settings → 界面 → 性能 is reachable and rendered by PerformancePane.
const { SETTINGS_CATEGORIES } = await import('../components/settings/settingsSchema');
const { PERFORMANCE_SETTINGS_PAGE } = await import('../components/settings/PerformancePane');
const performancePage = SETTINGS_CATEGORIES.flatMap((category) => category.groups)
  .flatMap((group) => group.vendors).find((page) => page.key === PERFORMANCE_SETTINGS_PAGE);
assert.ok(performancePage, 'the performance page is registered in the settings schema');

console.log('performanceDefaults.verify: tier defaults, user overrides and consumers passed');
