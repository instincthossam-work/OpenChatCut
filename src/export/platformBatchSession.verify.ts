import assert from 'node:assert/strict';
import { buildBatchExportQueue, startBatchItem } from './platformBatchExport';
import { createPlatformBatchSession } from './platformBatchSession';

// The batch session outlives the export dialog: a dialog that closes and
// reopens (a brand-new subscriber) must see the same queue and running
// flag, a second batch must be refused while one runs, and cancel must
// reach the job that is currently exporting.

const session = createPlatformBatchSession();

// Fresh session: empty queue, not running, no cancel pending.
assert.deepEqual(session.getSnapshot(), { queue: [], running: false, savedAt: null });
assert.equal(session.isCancelRequested(), false);
assert.equal(session.requestCancel(), null, 'no current job before start');

// Start publishes the queue + running to subscribers.
const queue = buildBatchExportQueue('v', ['youtube-shorts', 'tiktok']);
const seen: string[] = [];
const unsubscribe = session.subscribe(() => {
  const snapshot = session.getSnapshot();
  seen.push(`${snapshot.running}:${snapshot.queue.map((item) => item.status).join(',')}`);
});
assert.equal(session.tryStart(queue), true, 'first start accepted');
assert.equal(session.getSnapshot().running, true);
assert.deepEqual(session.getSnapshot().queue.map((item) => item.presetId),
  ['youtube-shorts', 'tiktok']);

// Double start is refused and leaves the running batch untouched.
const otherQueue = buildBatchExportQueue('v', ['youtube']);
assert.equal(session.tryStart(otherQueue), false, 'second start refused while running');
assert.deepEqual(session.getSnapshot().queue.map((item) => item.presetId),
  ['youtube-shorts', 'tiktok'], 'refused start does not replace the queue');
assert.equal(session.getSnapshot().running, true);

// update() publishes every queue transition to subscribers.
session.update(startBatchItem(queue, 'youtube-shorts'));
assert.equal(session.getSnapshot().queue[0].status, 'running');
assert.ok(seen.length >= 2, 'start and update both notified subscribers');
assert.equal(seen.at(-1), 'true:running,pending');

// "Close and reopen": the old subscriber goes away, a new one reads the
// exact same snapshot (same frozen object) — queue and running survive.
unsubscribe();
const beforeReopen = session.getSnapshot();
let reopenedNotifications = 0;
const unsubscribeReopened = session.subscribe(() => { reopenedNotifications += 1; });
assert.equal(session.getSnapshot(), beforeReopen, 'reopened dialog reads the same snapshot');
assert.equal(session.getSnapshot().running, true, 'still running after reopen');
assert.deepEqual(session.getSnapshot().queue.map((item) => item.status),
  ['running', 'pending'], 'queue progress survives reopen');

// Cancel returns the current job id and marks the session cancelled.
session.setCurrentJobId('job-1');
assert.equal(session.requestCancel(), 'job-1', 'cancel returns the running job id');
assert.equal(session.isCancelRequested(), true);

// finish() stops running and clears the current job, but keeps the final
// queue as the last batch's summary.
session.finish();
assert.equal(session.getSnapshot().running, false);
assert.deepEqual(session.getSnapshot().queue.map((item) => item.status),
  ['running', 'pending'], 'final queue kept as summary after finish');
assert.ok(reopenedNotifications >= 1, 'finish notified the reopened subscriber');
assert.equal(session.requestCancel(), null, 'no current job after finish');

// A new batch can start after finish, and the stale cancel flag from the
// previous batch is cleared so it cannot cancel the new queue.
assert.equal(session.tryStart(otherQueue), true, 'start after finish accepted');
assert.equal(session.isCancelRequested(), false, 'tryStart clears the cancel flag');
assert.equal(session.getSnapshot().running, true);
assert.deepEqual(session.getSnapshot().queue.map((item) => item.presetId), ['youtube']);
session.finish();
unsubscribeReopened();

// Sessions are independent instances (no module singleton): a second
// workspace session starts empty even while the first holds a summary.
const second = createPlatformBatchSession();
assert.deepEqual(second.getSnapshot(), { queue: [], running: false, savedAt: null });

// clearSummary dismisses a finished summary, but never a running batch
// and never an already-empty queue.
assert.equal(second.clearSummary(), false, 'clear on empty fresh session refused');
let clearNotifications = 0;
const unsubscribeClear = second.subscribe(() => { clearNotifications += 1; });
assert.equal(second.tryStart(buildBatchExportQueue('v', ['tiktok'])), true);
const runningSnapshot = second.getSnapshot();
const notificationsWhileRunning = clearNotifications;
assert.equal(second.clearSummary(), false, 'clear while running refused');
assert.equal(second.getSnapshot(), runningSnapshot, 'refused clear leaves queue untouched');
assert.equal(clearNotifications, notificationsWhileRunning,
  'refused clear does not notify subscribers');
second.finish();
const notificationsBeforeClear = clearNotifications;
assert.equal(second.clearSummary(), true, 'clear after finish accepted');
assert.deepEqual(second.getSnapshot(), { queue: [], running: false, savedAt: null },
  'clear empties the queue, stays not running, and drops the saved time');
assert.ok(clearNotifications > notificationsBeforeClear, 'clear notified subscribers');
assert.equal(second.clearSummary(), false, 'second clear on empty queue refused');
unsubscribeClear();

// savedAt: seeded from the restored summary, re-stamped when the queue
// is persisted (status-signature change), untouched by percent-only
// ticks and by finish, dropped on clear. A new batch replaces the old
// summary's time at start, so a finished new batch never shows the
// previous batch's time.
{
  const restoredAt = 1_700_000_000_000;
  const seeded = createPlatformBatchSession({
    initialQueue: buildBatchExportQueue('v', ['tiktok']).map(
      (entry) => ({ ...entry, status: 'done' as const, percent: 100 }),
    ),
    initialSavedAt: restoredAt,
  });
  assert.equal(seeded.getSnapshot().savedAt, restoredAt,
    'restored summary keeps its saved time');
  // Percent-only publish: same signature, no persistence, same stamp.
  seeded.update(seeded.getSnapshot().queue.map((entry) => ({ ...entry, percent: 42 })));
  assert.equal(seeded.getSnapshot().savedAt, restoredAt,
    'percent-only update does not move savedAt');
  // Starting a new batch re-stamps to now, replacing the old time.
  const beforeStart = Date.now();
  assert.equal(seeded.tryStart(buildBatchExportQueue('v', ['youtube'])), true);
  const startedAt = seeded.getSnapshot().savedAt;
  assert.ok(startedAt !== null && startedAt >= beforeStart && startedAt <= Date.now(),
    'tryStart stamps savedAt with the start/persist time');
  // A status transition re-stamps; finish with an unchanged queue does not.
  seeded.update(seeded.getSnapshot().queue.map(
    (entry) => ({ ...entry, status: 'done' as const, percent: 100 }),
  ));
  const finishedAt = seeded.getSnapshot().savedAt;
  assert.ok(finishedAt !== null && finishedAt >= (startedAt as number),
    'final status transition stamps the finish time');
  seeded.finish();
  assert.equal(seeded.getSnapshot().savedAt, finishedAt,
    'finish keeps the last persisted time');
  assert.equal(seeded.clearSummary(), true);
  assert.equal(seeded.getSnapshot().savedAt, null, 'clear drops the saved time');
  // No initial queue: a stray initialSavedAt is ignored.
  assert.equal(
    createPlatformBatchSession({ initialSavedAt: restoredAt }).getSnapshot().savedAt,
    null,
    'initialSavedAt without a queue reads as unknown',
  );
}

console.log('platformBatchSession.verify OK (double-start refused/update publishes/reopen keeps queue/cancel returns job/finish keeps summary/restart clears cancel/clear summary/savedAt seed+restamp)');
