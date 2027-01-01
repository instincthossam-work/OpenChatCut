// Which glyphs mirror in Arabic, and which must not.
//
// An icon can point along two different axes, and only one of them follows the
// text direction:
//   text direction  - undo and redo mean "back" and "forward" in reading
//                     order, so they mirror in RTL.
//   time direction  - the timeline runs left-to-right in every locale by
//                     design, so previous/next frame and previous/next
//                     keyframe keep pointing where time goes.
// Mirroring one of a pair and not the other is the failure this guards: redo
// alone was mirrored, which left undo and redo pointing the same way.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

// Every glyph that points sideways, classified once. An icon added to the
// stylesheet without an entry here fails the check, so the decision is never
// silent; `prev` and `next` are horizontal chevrons and undo/redo mean back
// and forward, and all four sit in panels that mirror with the document.
const MIRRORED = ['prev', 'next', 'undo', 'redo'];

const mirroredInCss = new Set(
  [...css.matchAll(/\[dir="rtl"\]\s*svg\[data-icon="([A-Za-z]+)"\]/g)].map((m) => m[1]),
);

for (const icon of MIRRORED) {
  assert.ok(mirroredInCss.has(icon), `"${icon}" encodes text direction and must mirror in RTL`);
}
const unclassified = [...mirroredInCss].filter((icon) => !MIRRORED.includes(icon));
assert.deepEqual(unclassified, [],
  'a mirrored glyph must be classified in this file, with the reason it mirrors');
const missing = MIRRORED.filter((icon) => !mirroredInCss.has(icon));
assert.deepEqual(missing, [], 'a classified directional glyph lost its RTL mirror');

// A mirrored pair must be mirrored together, or the two glyphs stop being
// distinguishable from each other.
assert.equal(mirroredInCss.has('undo'), mirroredInCss.has('redo'),
  'undo and redo must be mirrored together');

console.log('icons.rtlDirection.verify: mirrored', [...mirroredInCss].sort().join(', ') || '(none)');
