// remove_background agent tool: registration, schema, source resolution, replace flag, cancel/error mapping.
// npx tsx src/agent/tools/background-removal-tools.verify.ts
import assert from 'node:assert/strict';
import type { AgentContext } from '../context';
import type { MediaAsset, TimelineItem, TimelineState } from '../../editor/types';
import { TOOL_SCHEMAS, executeTool } from '../tools';
import { toolExecutionMode } from './execution-modes';
import { routedToolNames } from '../tool-routing';
import { BackgroundRemovalCancelledError } from '../../background-removal/removalPlan';
import {
  BACKGROUND_REMOVAL_TOOL_NAMES, __setBackgroundRemovalRunnerForVerification, execBackgroundRemovalTool,
  type BackgroundRemovalRunner,
} from './background-removal-tools';

const items: TimelineItem[] = [
  { id: 'vid_123', track: 'v1', startFrame: 0, durationInFrames: 60, name: 'talk.mp4', kind: 'video', src: '/media/uploads/talk.mp4' },
  { id: 'img_456', track: 'v2', startFrame: 0, durationInFrames: 60, name: 'me.jpg', kind: 'image', src: '/media/uploads/me.jpg' },
  { id: 'aud_789', track: 'a1', startFrame: 0, durationInFrames: 60, name: 'vo.wav', kind: 'audio', src: '/media/uploads/vo.wav' },
  { id: 'txt_000', track: 'v3', startFrame: 0, durationInFrames: 60, name: 'Title', kind: 'text' },
] as TimelineItem[];
const assets: MediaAsset[] = [
  { id: 'asset_vid', name: 'pool.mp4', kind: 'video', src: '/media/uploads/pool.mp4', durationInFrames: 90 },
  { id: 'asset_aud', name: 'song.mp3', kind: 'audio', src: '/media/uploads/song.mp3', durationInFrames: 90 },
];
const progress: string[] = [];
const ctx = {
  commands: { batch: () => undefined },
  getState: () => ({ fps: 30, items, tracks: {} }) as unknown as TimelineState,
  getDoc: () => ({ assets }),
  onToolProgress: (note: string) => progress.push(note),
} as unknown as AgentContext;

const calls: Parameters<BackgroundRemovalRunner>[] = [];
const cutout = (name: string): MediaAsset => ({ id: 'nobg_1', name, kind: 'video', src: `/media/uploads/${name}`, durationInFrames: 60 });
__setBackgroundRemovalRunnerForVerification(async (host, request) => {
  calls.push([host, request]);
  request.onNote?.('background removal: frame 30/60');
  const kind = request.source.kind === 'image' ? 'image' : 'video';
  return {
    asset: cutout(kind === 'image' ? 'me-nobg.png' : 'talk-nobg.webm'),
    engine: 'mediapipe', kind, width: 640, height: 360,
    ...(kind === 'video' ? { framesProcessed: 60, codec: 'vp9', hasAudio: true } : { codec: 'png' }),
    ...(request.replaceItemId ? { replacedItemId: request.replaceItemId } : {}),
  };
});

// 1. Registered once, exclusive (it mutates), routed by English/Chinese/Arabic requests.
assert.equal(TOOL_SCHEMAS.filter((tool) => tool.name === 'remove_background').length, 1);
assert.ok(BACKGROUND_REMOVAL_TOOL_NAMES.has('remove_background'));
assert.equal(toolExecutionMode('remove_background', {}), 'exclusive');
for (const request of ['please remove the background from my clip', '帮我抠像', 'عايز إزالة الخلفية من الفيديو']) {
  assert.ok(routedToolNames(request, false).has('remove_background'), `routed for "${request}"`);
}
assert.ok(!routedToolNames('remove the background', true).has('remove_background'), 'not offered in read-only routing');
const schema = TOOL_SCHEMAS.find((tool) => tool.name === 'remove_background')!;
assert.deepEqual(Object.keys(schema.input_schema.properties ?? {}).sort(), ['assetId', 'itemId', 'replaceClip']);

// 2. Clip by id prefix, with replaceClip → one runner call carrying replaceItemId; result is reported.
{
  const result = await execBackgroundRemovalTool('remove_background', { itemId: 'vid_', replaceClip: true }, ctx) as Record<string, unknown>;
  assert.equal(calls.length, 1);
  const [host, request] = calls[0]!;
  assert.equal(host.commands, ctx.commands);
  assert.equal(host.getState().fps, 30);
  assert.deepEqual(request.source, { src: '/media/uploads/talk.mp4', kind: 'video', name: 'talk.mp4' });
  assert.equal(request.replaceItemId, 'vid_123');
  assert.deepEqual(progress, ['background removal: frame 30/60'], 'progress notes reach the run status');
  assert.equal(result.ok, true);
  assert.equal(result.assetId, 'nobg_1');
  assert.equal(result.replacedItemId, 'vid_123');
  assert.equal(result.format, 'webm/vp9+alpha');
  assert.equal(result.engine, 'mediapipe');
}

// 3. Image clip without replace; pool asset; dispatch through the shared registry.
{
  const result = await execBackgroundRemovalTool('remove_background', { itemId: 'img_456' }, ctx) as Record<string, unknown>;
  assert.equal(calls[1]![1].replaceItemId, undefined, 'default only adds the asset');
  assert.equal(result.format, 'png+alpha');
  const viaRegistry = await executeTool('remove_background', { assetId: 'asset_v' }, ctx) as Record<string, unknown>;
  assert.equal(viaRegistry.ok, true);
  assert.deepEqual(calls[2]![1].source, { src: '/media/uploads/pool.mp4', kind: 'video', name: 'pool.mp4' });
}

// 4. Validation never starts a job.
const before = calls.length;
const errorOf = async (args: Record<string, unknown>) => (await execBackgroundRemovalTool('remove_background', args, ctx) as { error?: string }).error ?? '';
assert.match(await errorOf({}), /itemId .* or assetId/);
assert.match(await errorOf({ itemId: 'nope' }), /no timeline clip/);
assert.match(await errorOf({ itemId: 'aud_789' }), /needs a video or image clip/);
assert.match(await errorOf({ itemId: 'txt_000' }), /needs a video or image clip/);
assert.match(await errorOf({ assetId: 'asset_aud' }), /needs video or image media/);
assert.match(await errorOf({ assetId: 'missing' }), /no media-pool asset/);
assert.match(await errorOf({ assetId: 'asset_vid', replaceClip: true }), /replaceClip needs itemId/);
assert.equal(calls.length, before, 'invalid requests never reach the pipeline');
assert.match(String((await execBackgroundRemovalTool('other', {}, ctx) as { error: string }).error), /unknown tool/);

// 5. Replacement skipped, cancel and failure map to structured results.
__setBackgroundRemovalRunnerForVerification(async () => ({ asset: cutout('x-nobg.webm'), engine: 'mediapipe', kind: 'video' }));
const skipped = await execBackgroundRemovalTool('remove_background', { itemId: 'vid_123', replaceClip: true }, ctx) as Record<string, unknown>;
assert.equal(skipped.replacedItemId, undefined);
assert.match(String(skipped.note), /not replaced/);
__setBackgroundRemovalRunnerForVerification(async () => { throw new BackgroundRemovalCancelledError(); });
assert.deepEqual(await execBackgroundRemovalTool('remove_background', { itemId: 'vid_123' }, ctx), {
  error: 'background removal was cancelled', cancelled: true,
});
__setBackgroundRemovalRunnerForVerification(async () => { throw new Error('this browser cannot encode VP9/VP8 WebM'); });
assert.match(await errorOf({ itemId: 'vid_123' }), /cannot encode VP9\/VP8/);
__setBackgroundRemovalRunnerForVerification(null);

console.log('remove_background tool checks passed');
