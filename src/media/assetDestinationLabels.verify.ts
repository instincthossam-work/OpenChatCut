// "Add to:" in the media context menu offered two buttons side by side. Half a
// narrow menu is enough for the Chinese labels and not for the Arabic ones, so
// an Arabic user saw "محا…" and "الخ…" - two buttons that name nothing. RTL now
// stacks them; this verify ties that override to the base rule it exists for.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

function block(selector: string): string {
  const at = css.indexOf(selector);
  assert.ok(at >= 0, `no rule for ${selector}`);
  const open = css.indexOf('{', at);
  return css.slice(open + 1, css.indexOf('}', open));
}

const base = block('.cc-asset-menu-destination-buttons {');
assert.ok(/grid-template-columns:\s*1fr 1fr/.test(base), 'the destination buttons no longer share one row; the RTL stacking below is dead weight');

const rtl = block('[dir="rtl"] .cc-asset-menu-destination-buttons {');
assert.ok(/grid-template-columns:\s*1fr\b/.test(rtl), 'an RTL "add to" menu still halves the width, so both Arabic labels truncate');

const rtlButton = block('[dir="rtl"] .cc-asset-menu-destination-buttons button {');
assert.ok(/justify-content:\s*flex-start/.test(rtlButton), 'an RTL destination button does not start at the reading edge');

const rtlLabel = block('[dir="rtl"] .cc-asset-menu-destination-buttons .cc-media-menu-item-label {');
assert.ok(/white-space:\s*normal/.test(rtlLabel), 'an RTL destination label is still forced onto one line, so the longest Arabic name trims');

const label = block('.cc-media-menu-item-label {');
assert.ok(/text-overflow:\s*ellipsis/.test(label), 'the label lost its ellipsis, so a long name would spill instead of trimming');

console.log('assetDestinationLabels.verify: an RTL "add to" menu gives each Arabic label its own row');
