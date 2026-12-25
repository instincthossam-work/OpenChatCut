// The timeline caption cue centred its label, so a label wider than the cue
// clipped at both ends and kept the tail: an Arabic cue read "… المنتج الجديد"
// and lost the words that name it. The RTL override has to start the label at
// the reading edge, and it has to stay tied to the base rule that centres it -
// if the base stops centring, this rule is dead weight and should go.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

function block(selector: string): string {
  const at = css.indexOf(selector);
  assert.ok(at >= 0, `no rule for ${selector}`);
  const open = css.indexOf('{', at);
  const close = css.indexOf('}', open);
  return css.slice(open + 1, close);
}

const base = block('.cc-caption-track-cue {');
assert.ok(/justify-content:\s*center/.test(base), 'the caption cue no longer centres its label; the RTL override below is unnecessary and this verify should be revisited');

const cue = block('[dir="rtl"] .cc-caption-track-cue {');
assert.ok(/justify-content:\s*flex-start/.test(cue), 'an RTL caption cue still centres its label, so a long label loses its beginning');

const label = block('[dir="rtl"] .cc-caption-track-cue > span {');
assert.ok(/text-align:\s*start/.test(label), 'an RTL caption cue label is not aligned to the reading edge');
assert.ok(/unicode-bidi:\s*plaintext/.test(label), 'an RTL caption cue label forces Arabic direction on Latin text');

console.log('captionCueLabelDirection.verify: an RTL caption cue keeps the beginning of its label');
