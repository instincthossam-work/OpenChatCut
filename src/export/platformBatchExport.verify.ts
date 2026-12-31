import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLATFORM_PRESETS } from './platformPresets';
import {
  batchExportProgress,
  buildBatchExportQueue,
  cancelRemainingBatchItems,
  completeBatchItem,
  failBatchItem,
  normalizeBatchSelection,
  retryableBatchPresetIds,
  runBatchExportQueue,
  startBatchItem,
  toggleBatchSelection,
  type BatchExportItemOutcome,
} from './platformBatchExport';

// Selection normalization: dedupe, unknown/non-string dropped, stable
// preset-list order regardless of click order.
assert.deepEqual(
  normalizeBatchSelection(['tiktok', 'youtube-shorts', 'tiktok', 'bogus', 42, null, 'custom']),
  ['youtube-shorts', 'tiktok'],
  'dedupe + unknown dropped + preset order',
);
assert.deepEqual(normalizeBatchSelection([]), [], 'empty selection stays empty');
assert.deepEqual(toggleBatchSelection([], 'tiktok'), ['tiktok'], 'toggle adds');
assert.deepEqual(toggleBatchSelection(['tiktok'], 'tiktok'), [], 'toggle removes');
assert.deepEqual(
  toggleBatchSelection(['tiktok'], 'youtube-shorts'),
  ['youtube-shorts', 'tiktok'],
  'toggle keeps preset order',
);
assert.deepEqual(toggleBatchSelection(['tiktok'], 'bogus'), ['tiktok'], 'toggle unknown is a no-op');

// Queue building: per-platform file names, no suffix stacking even when the
// base already carries a (different or stacked) platform suffix.
{
  const queue = buildBatchExportQueue('my-video', ['tiktok', 'youtube', 'tiktok']);
  assert.deepEqual(
    queue.map((item) => item.filename),
    ['my-video-tiktok.mp4', 'my-video-youtube.mp4'],
    'one correctly named file per platform, deduped',
  );
  assert.ok(queue.every((item) => item.status === 'pending' && item.percent === 0 && item.error === null));
  assert.deepEqual(
    buildBatchExportQueue('my-video-tiktok', ['youtube']).map((item) => item.filename),
    ['my-video-youtube.mp4'],
    'existing suffix replaced, not stacked',
  );
  assert.deepEqual(
    buildBatchExportQueue('my-video-tiktok-youtube', ['tiktok']).map((item) => item.filename),
    ['my-video-tiktok.mp4'],
    'already-stacked suffix heals',
  );
  assert.deepEqual(buildBatchExportQueue('my-video', []), [], 'empty selection -> empty queue');
  assert.deepEqual(buildBatchExportQueue('my-video', ['bogus']), [], 'all-unknown selection -> empty queue');
  assert.equal(
    buildBatchExportQueue('my-video', ['tiktok'], '.mp4')[0].filename,
    'my-video-tiktok.mp4',
    'extension dot normalized',
  );
  // Every preset can be queued at once, in preset order.
  const all = buildBatchExportQueue('v', PLATFORM_PRESETS.map((preset) => preset.id).reverse());
  assert.deepEqual(
    all.map((item) => item.presetId),
    PLATFORM_PRESETS.map((preset) => preset.id),
    'full selection queues every preset in list order',
  );
  assert.equal(new Set(all.map((item) => item.filename)).size, all.length, 'filenames unique');
}

// Pure transitions + progress math.
{
  let queue = buildBatchExportQueue('v', ['youtube-shorts', 'tiktok', 'youtube']);
  assert.deepEqual(batchExportProgress(queue), {
    total: 3, pending: 3, running: 0, done: 0, failed: 0, cancelled: 0, percent: 0, finished: false,
  });
  queue = startBatchItem(queue, 'youtube-shorts');
  assert.equal(queue[0].status, 'running');
  // Completing a non-running item is a no-op, not a state corruption.
  assert.equal(completeBatchItem(queue, 'tiktok')[1].status, 'pending');
  queue = completeBatchItem(queue, 'youtube-shorts');
  assert.equal(queue[0].percent, 100);
  assert.equal(batchExportProgress(queue).percent, 33, '1/3 terminal = 33%');
  queue = failBatchItem(startBatchItem(queue, 'tiktok'), 'tiktok', 'boom');
  assert.equal(queue[1].status, 'failed');
  assert.equal(queue[1].error, 'boom');
  assert.equal(batchExportProgress(queue).percent, 67, '2/3 terminal = 67%');
  queue = cancelRemainingBatchItems(queue);
  assert.equal(queue[2].status, 'cancelled', 'pending cancelled by cancel-remaining');
  const progress = batchExportProgress(queue);
  assert.equal(progress.percent, 100);
  assert.equal(progress.finished, true);
  assert.deepEqual(
    [progress.done, progress.failed, progress.cancelled],
    [1, 1, 1],
  );
  // Cancel-remaining never touches a running item.
  const running = startBatchItem(buildBatchExportQueue('v', ['tiktok', 'youtube']), 'tiktok');
  const after = cancelRemainingBatchItems(running);
  assert.equal(after[0].status, 'running', 'running item survives cancel-remaining');
  assert.equal(after[1].status, 'cancelled');
  // Empty queue progress: 0%, not finished, no divide-by-zero.
  assert.deepEqual(batchExportProgress([]), {
    total: 0, pending: 0, running: 0, done: 0, failed: 0, cancelled: 0, percent: 0, finished: false,
  });
}

// Retry selection: only failed/cancelled items, deduped, in preset order
// regardless of queue order; done/pending/running never retry.
{
  assert.deepEqual(retryableBatchPresetIds([]), [], 'empty queue -> nothing to retry');
  const allDone = buildBatchExportQueue('v', ['tiktok', 'youtube'])
    .map((item) => ({ ...item, status: 'done' as const, percent: 100 }));
  assert.deepEqual(retryableBatchPresetIds(allDone), [], 'all done -> nothing to retry');
  // Queue order deliberately reversed vs preset order (youtube before
  // tiktok in the queue, tiktok first in PLATFORM_PRESETS), with a done,
  // a pending and a running item mixed in.
  const mixed = [
    { ...buildBatchExportQueue('v', ['youtube'])[0], status: 'cancelled' as const },
    { ...buildBatchExportQueue('v', ['youtube-shorts'])[0], status: 'done' as const, percent: 100 },
    { ...buildBatchExportQueue('v', ['tiktok'])[0], status: 'failed' as const, error: 'boom' },
    { ...buildBatchExportQueue('v', ['instagram-reels'])[0], status: 'pending' as const },
    { ...buildBatchExportQueue('v', ['facebook-reels'])[0], status: 'running' as const },
  ];
  assert.deepEqual(
    retryableBatchPresetIds(mixed),
    ['tiktok', 'youtube'],
    'failed+cancelled picked in preset order, done/pending/running excluded',
  );
  // Duplicated queue entries (same preset twice, both retryable) dedupe.
  const duplicated = [...mixed, mixed[2], mixed[0]];
  assert.deepEqual(
    retryableBatchPresetIds(duplicated),
    ['tiktok', 'youtube'],
    'duplicate retryable entries deduped',
  );
}

async function main(): Promise<void> {
  // Sequential runner: items run one at a time, in order, percent reports
  // land on the running item, and every transition is published.
  {
    const order: string[] = [];
    let active = 0;
    let maxActive = 0;
    const snapshots: number[] = [];
    const final = await runBatchExportQueue(
      buildBatchExportQueue('v', ['youtube', 'tiktok', 'youtube-shorts']),
      async (item, reportPercent) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        order.push(item.presetId);
        reportPercent(50);
        await Promise.resolve();
        active -= 1;
        return { status: 'done' } satisfies BatchExportItemOutcome;
      },
      { onUpdate: (queue) => snapshots.push(batchExportProgress(queue).percent) },
    );
    assert.deepEqual(order, ['youtube-shorts', 'tiktok', 'youtube'], 'runs in preset order');
    assert.equal(maxActive, 1, 'strictly sequential, never parallel');
    assert.ok(final.every((item) => item.status === 'done' && item.percent === 100));
    assert.equal(batchExportProgress(final).percent, 100);
    assert.ok(snapshots.length >= 6, 'start+finish published per item');
  }

  // Failure isolation: a throwing item and a failed-result item are recorded
  // and the rest of the queue still runs to completion.
  {
    const ran: string[] = [];
    const final = await runBatchExportQueue(
      buildBatchExportQueue('v', ['youtube-shorts', 'instagram-reels', 'tiktok', 'youtube']),
      async (item) => {
        ran.push(item.presetId);
        if (item.presetId === 'instagram-reels') throw new Error('render exploded');
        if (item.presetId === 'tiktok') return { status: 'failed', error: 'disk full' };
        return { status: 'done' };
      },
    );
    assert.deepEqual(ran, ['youtube-shorts', 'instagram-reels', 'tiktok', 'youtube'],
      'items after failures still run');
    assert.deepEqual(final.map((item) => item.status), ['done', 'failed', 'failed', 'done']);
    assert.equal(final[1].error, 'render exploded', 'thrown error recorded');
    assert.equal(final[2].error, 'disk full', 'failed-result error recorded');
    const progress = batchExportProgress(final);
    assert.deepEqual([progress.done, progress.failed, progress.percent, progress.finished],
      [2, 2, 100, true]);
  }

  // Cancel remaining: flag raised while item 1 runs -> item 1 finishes,
  // everything not yet started is cancelled and never executes.
  {
    let cancel = false;
    const ran: string[] = [];
    const final = await runBatchExportQueue(
      buildBatchExportQueue('v', ['youtube-shorts', 'tiktok', 'youtube']),
      async (item) => {
        ran.push(item.presetId);
        cancel = true;
        return { status: 'done' };
      },
      { shouldCancel: () => cancel },
    );
    assert.deepEqual(ran, ['youtube-shorts'], 'no item starts after cancel');
    assert.deepEqual(final.map((item) => item.status), ['done', 'cancelled', 'cancelled']);
  }

  // Cancel before start: nothing runs, all cancelled. A user-cancelled
  // running item is 'cancelled', not 'failed', and remaining still cancel.
  {
    let ran = 0;
    const final = await runBatchExportQueue(
      buildBatchExportQueue('v', ['tiktok', 'youtube']),
      async () => { ran += 1; return { status: 'done' }; },
      { shouldCancel: () => true },
    );
    assert.equal(ran, 0, 'cancelled before start runs nothing');
    assert.ok(final.every((item) => item.status === 'cancelled'));

    let cancel = false;
    const cancelledMidRun = await runBatchExportQueue(
      buildBatchExportQueue('v', ['tiktok', 'youtube']),
      async () => { cancel = true; return { status: 'cancelled' }; },
      { shouldCancel: () => cancel },
    );
    assert.deepEqual(cancelledMidRun.map((item) => item.status), ['cancelled', 'cancelled'],
      'mid-run cancel recorded as cancelled, remaining cancelled too');
  }

  // Empty queue: runner resolves immediately without calling the executor.
  {
    let ran = 0;
    const final = await runBatchExportQueue([], async () => {
      ran += 1;
      return { status: 'done' };
    });
    assert.deepEqual(final, []);
    assert.equal(ran, 0);
  }

  // Wiring guard: the dialog really drives this queue through the existing
  // single-export job path, and the batch UI is present in the video tab.
  const workflow = readFileSync(new URL('./useExportWorkflow.ts', import.meta.url), 'utf8');
  const tabs = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
  assert.ok(workflow.includes('runBatchExportQueue'), 'workflow runs the batch queue');
  assert.ok(workflow.includes('startExportJob'), 'batch items start real export jobs');
  assert.ok(workflow.includes("destination.type === 'browser-file'"),
    'single-file destination refused for batch');
  assert.ok(tabs.includes('toggleBatchSelection'), 'video tab has batch multi-select');
  assert.ok(tabs.includes('onRunBatch'), 'video tab has export-all-selected action');
  assert.ok(tabs.includes('onCancelBatch'), 'video tab has batch cancel');
  assert.ok(tabs.includes('retryableBatchPresetIds'), 'video tab offers retry of failed/cancelled');
  // The batch session lives in the workspace, not the dialog hook: closing
  // the dialog must not lose the queue, and reopening must not allow a
  // second batch alongside the running one.
  assert.ok(workflow.includes('batchSession.tryStart'), 'batch claims the workspace session');
  assert.ok(workflow.includes('batchSession.requestCancel'), 'cancel goes through the session');
  assert.ok(!workflow.includes('batchCancelRef') && !workflow.includes('batchJobIdRef'),
    'no dialog-local batch cancel/job refs left');
  const workspaceUi = readFileSync(new URL('../editor/useEditorWorkspaceUi.ts', import.meta.url), 'utf8');
  assert.ok(workspaceUi.includes('createPlatformBatchSession'),
    'session created next to exportJobs in the workspace');

  console.log('platformBatchExport.verify OK (dedupe/order/naming/progress/retry/failure-isolation/cancel/empty)');
}

await main();
