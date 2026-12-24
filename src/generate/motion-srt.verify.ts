import assert from 'node:assert/strict';
import { buildMotionSrt, hasMotionCaptions, srtTime } from './motion-srt';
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

console.log('motion-srt.verify: ok');
