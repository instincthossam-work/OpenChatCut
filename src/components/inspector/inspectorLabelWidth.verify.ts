// An inspector row gives its label a fixed 44px column. Two-character Chinese
// labels fit; Arabic transform labels do not, and three rows read "المقيا…" -
// identical fragments in a column where the label is the only way to tell the
// rows apart. RTL widens that column.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');

function block(selector: string): string {
  const at = css.indexOf(selector);
  assert.ok(at >= 0, `no rule for ${selector}`);
  const open = css.indexOf('{', at);
  return css.slice(open + 1, css.indexOf('}', open));
}

const base = block('.cc-insp-row {');
const baseFirst = Number(/grid-template-columns:\s*(\d+)px/.exec(base)?.[1]);
assert.ok(baseFirst > 0, 'the inspector row no longer starts with a fixed label column; the RTL override below is dead weight');

const rtl = block('[dir="rtl"] .cc-insp-row {');
const rtlFirst = Number(/grid-template-columns:\s*(\d+)px/.exec(rtl)?.[1]);
assert.ok(rtlFirst > baseFirst, `an RTL inspector row gives its label ${rtlFirst}px, no more than the ${baseFirst}px an LTR row gets`);

const rtlLabel = block('[dir="rtl"] .cc-insp-label {');
assert.ok(/white-space:\s*normal/.test(rtlLabel), 'an RTL inspector label still trims to one line, so the qualifier is cut');

console.log('inspectorLabelWidth.verify: an RTL inspector row has room for its Arabic label');
