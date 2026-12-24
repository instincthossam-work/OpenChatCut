import assert from 'node:assert/strict';
import {
  applyMotionSrt, buildMotionSrt, hasMotionCaptions, parseMotionSrt, srtTime,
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

console.log('motion-srt.verify: ok');
