import assert from 'node:assert/strict';
import {
  MOTION_ALL_RATIOS, submitMotionVideoVariants,
} from './motion';
import type { TimelineState } from '../editor/types';

// Render-all-sizes: same draft in every ratio, sequentially, each
// asset named with its ratio; one failed ratio keeps the rest.
assert.deepEqual([...MOTION_ALL_RATIOS], ['9:16', '4:5', '1:1', '16:9']);

const state = { fps: 30 } as TimelineState;
const calls: { ratio?: string; brandText?: string }[] = [];
const progress: string[] = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = (async (_url: string, init: { body: string }) => {
  const body = JSON.parse(init.body) as { ratio?: string; brandText?: string };
  calls.push(body);
  if (body.ratio === '1:1') {
    return {
      ok: false,
      status: 500,
      json: async () => ({ error: 'render exploded' }),
    };
  }
  return {
    ok: true,
    status: 200,
    json: async () => ({
      path: `/media/generated/clip-${body.ratio?.replace(':', 'x')}.mp4`,
      durationSeconds: 4,
    }),
  };
}) as typeof fetch;

try {
  const { assets, failures } = await submitMotionVideoVariants(
    { src: '/media/uploads/a.png', name: 'شورتس المنتج', brandText: '@premiumai.store' },
    state,
    (ratio, index, total) => progress.push(`${ratio} ${index + 1}/${total}`),
  );
  assert.deepEqual(calls.map((c) => c.ratio), ['9:16', '4:5', '1:1', '16:9'],
    'every ratio rendered in factory order');
  assert.ok(calls.every((c) => c.brandText === '@premiumai.store'),
    'draft settings ride along to every variant');
  assert.deepEqual(progress, ['9:16 1/4', '4:5 2/4', '1:1 3/4', '16:9 4/4'],
    'progress reported per ratio');
  assert.deepEqual(assets.map((a) => a.name),
    ['شورتس المنتج 9:16', 'شورتس المنتج 4:5', 'شورتس المنتج 16:9'],
    'surviving assets named with their ratio');
  assert.deepEqual(assets.map((a) => a.src), [
    '/media/generated/clip-9x16.mp4',
    '/media/generated/clip-4x5.mp4',
    '/media/generated/clip-16x9.mp4',
  ]);
  assert.deepEqual(failures, [{ ratio: '1:1', error: 'render exploded' }],
    'failed ratio reported, others kept');
} finally {
  globalThis.fetch = originalFetch;
}

console.log('motion-variants.verify: ok');
