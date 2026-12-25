import assert from 'node:assert/strict';
import {
  applyMotionSrt, buildMotionSrt, buildMotionVtt, hasMotionCaptions,
  parseMotionSrt, srtTime, vttTime,
} from './motion-srt';
import type { MotionSceneDraft } from './motion-scenes';

const scene = (caption: string, seconds: number | '' = ''): MotionSceneDraft => ({
  id: caption || 'x', src: '/media/a.png', name: 'a.png', caption, motion: '', seconds,
});

assert.equal(srtTime(0), '00:00:00,000');
assert.equal(srtTime(65.25), '00:01:05,250');
assert.equal(srtTime(3600), '01:00:00,000');
assert.equal(srtTime(-1), '00:00:00,000');

// No scenes / no captions -> null, and the UI gate agrees.
assert.equal(buildMotionSrt([], 5), null);
assert.equal(buildMotionSrt([scene(''), scene('  ')], 5), null);
assert.equal(hasMotionCaptions([scene('')]), false);
assert.equal(hasMotionCaptions([scene('أهلًا')]), true);

// Single scene: 0 -> its full duration.
assert.equal(
  buildMotionSrt([scene('أهلًا بالعالم')], 5),
  '1\n00:00:00,000 --> 00:00:05,000\nأهلًا بالعالم\n',
);

// Per-scene durations + crossfade midpoint hand-off, mirroring the
// burned ASS track: scenes 2s + 4s, starts 0 and 1.5, total 5.5.
assert.equal(
  buildMotionSrt([scene('الأولى', 2), scene('التانية', 4)], 5),
  '1\n00:00:00,000 --> 00:00:01,750\nالأولى\n'
  + '\n2\n00:00:01,750 --> 00:00:05,500\nالتانية\n',
);

// An uncaptioned middle scene keeps its time slot; cues renumber.
assert.equal(
  buildMotionSrt([scene('واحد', 2), scene('', 2), scene('تلاتة', 2)], 5),
  '1\n00:00:00,000 --> 00:00:01,750\nواحد\n'
  + '\n2\n00:00:03,250 --> 00:00:05,000\nتلاتة\n',
);

// Multi-line captions keep their lines, blank lines dropped.
assert.equal(
  buildMotionSrt([scene('سطر أول\n\nسطر تاني')], 3),
  '1\n00:00:00,000 --> 00:00:03,000\nسطر أول\nسطر تاني\n',
);

// Import parsing: BOM/CRLF/tags/dot-ms tolerated, junk blocks dropped.
assert.deepEqual(parseMotionSrt(null), []);
assert.deepEqual(parseMotionSrt('مش ملف ترجمة'), []);
assert.deepEqual(
  parseMotionSrt('\uFEFF1\r\n00:00:00,000 --> 00:00:01.500\r\n<i>أهلًا</i> {\\an8}بالعالم\r\n\r\n'
    + '00:01:05,250 --> 00:01:07,000 X1:10\r\nالتانية\n\n'
    + '3\n00:00:09,000 --> 00:00:08,000\nنهاية قبل البداية\n'),
  [
    { start: 0, end: 1.5, text: 'أهلًا بالعالم' },
    { start: 65.25, end: 67, text: 'التانية' },
  ],
);

// Round-trip: our own export re-imports onto the same scenes, and an
// uncaptioned middle scene stays empty (time mapping, not shifting).
{
  const original = [scene('واحد', 2), scene('', 2), scene('تلاتة', 2)];
  const back = applyMotionSrt(
    [scene('قديمة', 2), scene('قديمة', 2), scene('قديمة', 2)],
    5, buildMotionSrt(original, 5),
  );
  assert.deepEqual(back?.scenes.map((s) => s.caption), ['واحد', '', 'تلاتة']);
  assert.equal(back?.appliedCues, 2);
  assert.equal(back?.skippedCues, 0);
}

// Timing decides, not count: equal cue/scene counts with a late cue
// still skip the late cue instead of shifting captions by order.
{
  const out = applyMotionSrt([scene('', 2), scene('', 2)], 5,
    '1\n00:00:00,000 --> 00:00:01,000\nأ\n\n2\n00:00:40,000 --> 00:00:41,000\nب\n');
  assert.deepEqual(out?.scenes.map((s) => s.caption), ['أ', '']);
  assert.equal(out?.skippedCues, 1);
}

// More cues than scenes: cues join inside their scene window; a cue past
// the clip end is skipped and counted, not squeezed into the last scene.
{
  const out = applyMotionSrt([scene('', 4), scene('', 4)], 5,
    '1\n00:00:00,000 --> 00:00:01,000\nأ\n\n'
    + '2\n00:00:01,000 --> 00:00:02,000\nب\n\n'
    + '3\n00:00:04,000 --> 00:00:05,000\nج\n\n'
    + '4\n00:00:30,000 --> 00:00:31,000\nبرّه\n');
  assert.deepEqual(out?.scenes.map((s) => s.caption), ['أ\nب', 'ج']);
  assert.equal(out?.appliedCues, 3);
  assert.equal(out?.skippedCues, 1);
}

// Nothing valid / no scenes -> null, current captions untouched by caller.
assert.equal(applyMotionSrt([scene('خليها')], 5, 'زبالة'), null);
assert.equal(applyMotionSrt([], 5, buildMotionSrt([scene('أ')], 5)), null);
// Caption cap matches the scene input limit.
{
  const out = applyMotionSrt([scene('')], 5,
    `1\n00:00:00,000 --> 00:00:01,000\n${'أ'.repeat(400)}\n`);
  assert.equal(out?.scenes[0].caption.length, 280);
}

// Fit durations from cue timing: our own export restores the original
// per-scene durations even onto scenes that currently differ.
{
  const exported = buildMotionSrt([scene('الأولى', 2), scene('التانية', 4)], 5);
  const back = applyMotionSrt([scene('', 9), scene('', 9)], 5, exported, { fitDurations: true });
  assert.deepEqual(back?.scenes.map((x) => x.seconds), [2, 4]);
  assert.deepEqual(back?.scenes.map((x) => x.caption), ['الأولى', 'التانية']);
  assert.equal(back?.durationsFitted, true);
  assert.equal(back?.skippedCues, 0);
}

// External SRT, more cues than scenes: cues split evenly by count and
// scene boundaries align so burned captions start on their first cue.
// Cues 0-2,2-4 | 4-7,7-9 over 2 scenes -> starts 0 / 3.75, end 9.
{
  const out = applyMotionSrt([scene('', 5), scene('', 5)], 5,
    '1\n00:00:00,000 --> 00:00:02,000\nأ\n\n'
    + '2\n00:00:02,000 --> 00:00:04,000\nب\n\n'
    + '3\n00:00:04,000 --> 00:00:07,000\nج\n\n'
    + '4\n00:00:07,000 --> 00:00:09,000\nد\n',
    { fitDurations: true });
  assert.deepEqual(out?.scenes.map((x) => x.caption), ['أ\nب', 'ج\nد']);
  assert.deepEqual(out?.scenes.map((x) => x.seconds), [4.3, 5.2]); // drift-corrected: total stays 9s
  assert.equal(out?.durationsFitted, true);
}

// Fewer cues than scenes, or a derived duration outside 1-30s: no fit,
// timing-only import still applies and reports durationsFitted=false.
{
  const few = applyMotionSrt([scene('', 2), scene('', 2), scene('', 2)], 5,
    '1\n00:00:00,000 --> 00:00:01,000\nأ\n', { fitDurations: true });
  assert.equal(few?.durationsFitted, false);
  assert.deepEqual(few?.scenes.map((x) => x.seconds), [2, 2, 2]);
  const huge = applyMotionSrt([scene('', 5)], 5,
    '1\n00:00:00,000 --> 00:00:45,000\nطويلة\n', { fitDurations: true });
  assert.equal(huge?.durationsFitted, false);
  assert.equal(huge?.scenes[0].seconds, 5);
  assert.equal(huge?.scenes[0].caption, 'طويلة');
}


// WebVTT export: same cues/timing as SRT, dot milliseconds, WEBVTT
// header, and &, <, > escaped so a literal --> cannot break a cue.
assert.equal(vttTime(65.25), '00:01:05.250');
assert.equal(buildMotionVtt([], 5), null);
assert.equal(buildMotionVtt([scene(''), scene('  ')], 5), null);
assert.equal(
  buildMotionVtt([scene('الأولى', 2), scene('التانية', 4)], 5),
  'WEBVTT\n\n1\n00:00:00.000 --> 00:00:01.750\nالأولى\n'
  + '\n2\n00:00:01.750 --> 00:00:05.500\nالتانية\n',
);
assert.equal(
  buildMotionVtt([scene('أ & ب <ج> --> د')], 3),
  'WEBVTT\n\n1\n00:00:00.000 --> 00:00:03.000\nأ &amp; ب &lt;ج&gt; --&gt; د\n',
);

// WebVTT import: header/NOTE/STYLE skipped, cue identifiers and
// settings tolerated, MM:SS.mmm times, entities decoded back.
assert.deepEqual(
  parseMotionSrt('WEBVTT - عنوان\n\nNOTE تعليق\n00:00:00.000 --> 00:00:01.000\nمش ترجمة\n\n'
    + 'STYLE\n::cue { color: red }\n\n'
    + 'cue-1\n00:00.500 --> 00:02.000 align:start position:0%\nأهلًا &amp; &lt;بالعالم&gt;\n\n'
    + '00:03.000 --> 00:04.500\nالتانية\n'),
  [
    { start: 0.5, end: 2, text: 'أهلًا & <بالعالم>' },
    { start: 3, end: 4.5, text: 'التانية' },
  ],
);

// Round-trip: our own VTT re-imports onto the same scenes (incl. the
// uncaptioned middle scene), and fit-durations works from VTT too.
{
  const original = [scene('واحد', 2), scene('', 2), scene('تلاتة', 2)];
  const back = applyMotionSrt(
    [scene('قديمة', 2), scene('قديمة', 2), scene('قديمة', 2)],
    5, buildMotionVtt(original, 5),
  );
  assert.deepEqual(back?.scenes.map((s) => s.caption), ['واحد', '', 'تلاتة']);
  const fitted = applyMotionSrt([scene('', 9), scene('', 9)], 5,
    buildMotionVtt([scene('الأولى', 2), scene('التانية', 4)], 5),
    { fitDurations: true });
  assert.deepEqual(fitted?.scenes.map((x) => x.seconds), [2, 4]);
  assert.equal(fitted?.durationsFitted, true);
}

// Transition speed moves cue timing with the overlap: slow (0.8s)
// scenes 2s+4s start 0/1.2, hand off at 1.6, total 5.2; re-importing
// that export with fit restores the original durations.
assert.equal(
  buildMotionSrt([scene('الأولى', 2), scene('التانية', 4)], 5, 0.8),
  '1\n00:00:00,000 --> 00:00:01,600\nالأولى\n'
  + '\n2\n00:00:01,600 --> 00:00:05,200\nالتانية\n',
);
{
  const exported = buildMotionSrt([scene('الأولى', 2), scene('التانية', 4)], 5, 0.8);
  const back = applyMotionSrt([scene('', 9), scene('', 9)], 5, exported,
    { fitDurations: true, crossfadeSeconds: 0.8 });
  assert.deepEqual(back?.scenes.map((x) => x.seconds), [2, 4]);
  const timingOnly = applyMotionSrt([scene('', 2), scene('', 4)], 5, exported,
    { crossfadeSeconds: 0.8 });
  assert.deepEqual(timingOnly?.scenes.map((x) => x.caption), ['الأولى', 'التانية']);
}

console.log('motion-srt.verify: ok');
