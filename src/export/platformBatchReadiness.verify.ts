import assert from 'node:assert/strict';
import { assessPlatformBatchReadiness } from './platformBatchReadiness';

// Batch pre-flight readiness: one readiness checklist per selected
// platform, aggregated — advisory only, never throws on hostile input.

const vertical = { width: 1080, height: 1920, durationSeconds: 45 };
const fullMeta = {
  title: 'عنوان جاهز',
  description: 'وصف جاهز',
  hashtags: '#مصري',
  pinnedComment: '',
};
const base = { canvas: vertical, hasTimelineItems: true, hasSubtitles: true };

// Empty / all-unknown selection -> empty structured result, zero totals.
for (const selected of [[], ['nope', 42, null, 'custom', 'generic']]) {
  const empty = assessPlatformBatchReadiness({ ...base, selected });
  assert.deepEqual(empty.platforms, [], 'no platforms for empty/unknown selection');
  assert.deepEqual(
    empty.totals,
    { platforms: 0, fullyReady: 0, withIssues: 0 },
    'zero totals for empty/unknown selection',
  );
}
// Hostile shapes degrade instead of throwing.
assert.deepEqual(
  assessPlatformBatchReadiness(null as never).totals,
  { platforms: 0, fullyReady: 0, withIssues: 0 },
  'null input -> empty result',
);
assert.equal(
  assessPlatformBatchReadiness({ ...base, selected: 'tiktok' as never }).platforms.length,
  0,
  'non-array selection -> empty result',
);

// Dedupe + PLATFORM_PRESETS order regardless of input order
// (tiktok comes before youtube in the preset list).
const ordered = assessPlatformBatchReadiness({
  ...base,
  selected: ['youtube', 'tiktok', 'youtube', 'bogus', 'tiktok'],
  metaByPreset: { tiktok: fullMeta, youtube: fullMeta },
});
assert.deepEqual(
  ordered.platforms.map((entry) => entry.presetId),
  ['tiktok', 'youtube'],
  'deduped, preset order',
);

// A fully-ready platform: every item ok, no failing items.
const [tiktokReady] = ordered.platforms;
assert.equal(tiktokReady.ready, true, 'tiktok fully ready');
assert.equal(tiktokReady.readyCount, tiktokReady.totalCount, 'ready x/x');
assert.deepEqual(tiktokReady.failing, [], 'no failing items when ready');
// YouTube on a vertical canvas fails shape only (its meta is full),
// and has one fewer item (no duration ceiling).
const [, youtubeShape] = ordered.platforms;
assert.equal(youtubeShape.ready, false, 'youtube not ready on vertical canvas');
assert.deepEqual(
  youtubeShape.failing.map((entry) => entry.code),
  ['shape'],
  'youtube failing item is shape only',
);
assert.equal(youtubeShape.totalCount, tiktokReady.totalCount - 1, 'no duration item without a ceiling');
assert.ok(
  youtubeShape.failing.every((entry) => entry.labelKey.length > 0),
  'failing items carry a brief label key',
);

// Duration ceiling: 90s is fine for TikTok (600s) but over WhatsApp
// Status (60s) — only that platform reports the duration item.
const duration = assessPlatformBatchReadiness({
  ...base,
  canvas: { ...vertical, durationSeconds: 90 },
  selected: ['whatsapp-status', 'tiktok'],
  metaByPreset: { tiktok: fullMeta, 'whatsapp-status': fullMeta },
});
const [durationTiktok, durationWhatsapp] = duration.platforms;
assert.equal(durationTiktok.ready, true, 'tiktok ready at 90s');
assert.deepEqual(
  durationWhatsapp.failing.map((entry) => entry.code),
  ['duration'],
  'whatsapp-status failing item is duration only',
);
assert.equal(durationWhatsapp.readyCount, durationWhatsapp.totalCount - 1, 'one item short');

// Publish-text limits: Threads allows one topic tag, so two hashtags
// warn there while the same text is fine on TikTok.
const limits = assessPlatformBatchReadiness({
  ...base,
  selected: ['tiktok', 'threads'],
  metaByPreset: {
    tiktok: { ...fullMeta, hashtags: '#واحد #اتنين' },
    threads: { ...fullMeta, hashtags: '#واحد #اتنين' },
  },
});
assert.equal(limits.platforms[0].ready, true, 'two hashtags fine on tiktok');
assert.deepEqual(
  limits.platforms[1].failing.map((entry) => entry.code),
  ['hashtags'],
  'threads failing item is hashtags only',
);

// Meta isolation: one platform's missing text never leaks into another,
// in either direction.
const isolated = assessPlatformBatchReadiness({
  ...base,
  selected: ['tiktok', 'youtube'],
  metaByPreset: { tiktok: fullMeta },
});
assert.equal(isolated.platforms[0].ready, true, 'tiktok ready with its own meta');
assert.deepEqual(
  isolated.platforms[1].failing.map((entry) => entry.code),
  ['shape', 'title', 'description', 'hashtags'],
  'youtube reports its own missing text',
);
const isolatedReverse = assessPlatformBatchReadiness({
  ...base,
  selected: ['tiktok', 'youtube'],
  metaByPreset: { youtube: fullMeta, tiktok: null },
});
assert.deepEqual(
  isolatedReverse.platforms[0].failing.map((entry) => entry.code),
  ['title', 'description', 'hashtags'],
  'tiktok reports its own missing text',
);
assert.deepEqual(
  isolatedReverse.platforms[1].failing.map((entry) => entry.code),
  ['shape'],
  'youtube unaffected by tiktok missing text',
);

// Totals math across ready + duration-failing + limits-failing.
const totals = assessPlatformBatchReadiness({
  ...base,
  canvas: { ...vertical, durationSeconds: 90 },
  selected: ['threads', 'whatsapp-status', 'tiktok'],
  metaByPreset: {
    tiktok: fullMeta,
    'whatsapp-status': fullMeta,
    threads: { ...fullMeta, hashtags: '#واحد #اتنين' },
  },
});
assert.deepEqual(
  totals.totals,
  { platforms: 3, fullyReady: 1, withIssues: 2 },
  'totals: 3 platforms, 1 fully ready, 2 with issues',
);
assert.equal(
  totals.totals.fullyReady + totals.totals.withIssues,
  totals.totals.platforms,
  'totals add up',
);

// Advisory-only weird inputs, handled exactly like the single-platform
// readiness: NaN / negative duration never warns and never throws.
for (const durationSeconds of [Number.NaN, -5, Number.POSITIVE_INFINITY]) {
  const weird = assessPlatformBatchReadiness({
    ...base,
    canvas: { ...vertical, durationSeconds },
    selected: ['tiktok'],
    metaByPreset: { tiktok: fullMeta },
  });
  assert.equal(weird.platforms.length, 1, 'platform still assessed');
  assert.ok(
    !weird.platforms[0].failing.some((entry) => entry.code === 'duration'),
    'NaN/negative/non-finite duration does not warn',
  );
}
const nanCanvas = assessPlatformBatchReadiness({
  ...base,
  canvas: { width: Number.NaN, height: Number.NaN, durationSeconds: Number.NaN },
  selected: ['tiktok'],
  metaByPreset: { tiktok: fullMeta },
});
assert.equal(nanCanvas.platforms[0].totalCount, 8, 'NaN canvas still yields a checklist');
const emptyTimeline = assessPlatformBatchReadiness({
  canvas: vertical,
  hasTimelineItems: false,
  selected: ['tiktok'],
});
assert.deepEqual(
  emptyTimeline.platforms[0].failing.map((entry) => entry.code),
  ['timeline', 'title', 'description', 'hashtags', 'cover', 'subtitles'],
  'empty timeline + no meta + no subtitles all reported, shape/duration still ok',
);

console.log('platformBatchReadiness.verify OK (empty/unknown empty result/dedupe+order/ready vs duration vs text limits/meta isolation/totals/weird inputs advisory)');
