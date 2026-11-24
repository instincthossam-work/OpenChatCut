// The low-end `lite` preview proxy profile (src/device/performanceDefaults.ts):
// proxies >= 1080p sources at a 720p short edge, in its own cache slot, while
// the default profile keeps today's behaviour.
import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  handlePreviewProxyFile,
  parsePreviewProxyProfile,
  previewProxyReason,
  previewProxyScaleFilter,
  type PreviewSourceProbe,
} from './preview-proxy.ts';

const probe = (width: number, height: number, extra: Partial<PreviewSourceProbe> = {}): PreviewSourceProbe => ({
  durationMs: 60_000, width, height, codec: 'h264', longGop: false, unstableCodec: false, ...extra,
});

assert.equal(parsePreviewProxyProfile(null), 'standard');
assert.equal(parsePreviewProxyProfile('lite'), 'lite');
assert.equal(parsePreviewProxyProfile('LITE'), 'standard', 'unknown values fall back to standard');

// Standard profile is unchanged: 1080p plays directly.
assert.equal(previewProxyReason(probe(1920, 1080), false), null);
assert.equal(previewProxyReason(probe(3840, 2160), false), 'high-resolution');
// Lite profile: 1080p and up (either orientation) get a proxy; 720p does not.
assert.equal(previewProxyReason(probe(1920, 1080), false, 'lite'), 'low-end-device');
// (Portrait 1080x1920 already exceeds the standard landscape box.)
assert.equal(previewProxyReason(probe(1080, 1920), false, 'lite'), 'high-resolution');
assert.equal(previewProxyReason(probe(1440, 1080), false, 'lite'), 'low-end-device');
assert.equal(previewProxyReason(probe(3840, 2160), false, 'lite'), 'high-resolution');
assert.equal(previewProxyReason(probe(1280, 720), false, 'lite'), null);
assert.equal(previewProxyReason(probe(1280, 720, { longGop: true }), false, 'lite'), 'long-gop');
assert.equal(previewProxyReason(probe(1280, 720), true, 'lite'), 'direct-preview-failed');

assert.match(previewProxyScaleFilter(), /min\(1920,iw\)/, 'standard keeps the 1080p cap');
assert.match(previewProxyScaleFilter('lite'), /min\(720,ih\)/);
assert.match(previewProxyScaleFilter('lite'), /min\(720,iw\)/, 'portrait sources are capped on width');

// The proxy file route resolves the profile's own cache slot.
const kinds: string[] = [];
const fakeRes = { statusCode: 0, setHeader() {}, end() {} } as unknown as ServerResponse;
for (const url of ['/api/preview-proxy-file?src=a', '/api/preview-proxy-file?src=a&profile=lite']) {
  await handlePreviewProxyFile({ url } as IncomingMessage, fakeRes, {
    resolve: async () => ({ name: 'a.mp4', file: 'a.mp4', source: { size: 1, mtimeMs: 1 } }),
    cachePath: (_name, _source, kind, ext) => { kinds.push(kind); return `Z:/missing/${kind}.${ext}`; },
    atomicBuild: async () => {},
    runDerivative: async (_req, _res, _key, work) => work(new AbortController().signal),
    serveCached: async () => {},
    sendJson: () => {},
    handleError: (_res, _label, error) => { throw error; },
    logError: () => {},
  });
}
assert.deepEqual(kinds, ['proxy', 'proxy-lite']);

console.log('preview-proxy-profile.verify: lite proxy profile passed');
