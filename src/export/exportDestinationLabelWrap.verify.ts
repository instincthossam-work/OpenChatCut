// The export rail's tabs trim every line to one row. Chinese labels fit; the
// Arabic subtitle label did not, so the tile read "ملف الترجمة ال…" and stopped
// naming the export it produces. In RTL the label wraps instead.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../index.css', import.meta.url), 'utf8');

function block(selector: string): string {
  const at = css.indexOf(selector);
  assert.ok(at >= 0, `no rule for ${selector}`);
  const open = css.indexOf('{', at);
  return css.slice(open + 1, css.indexOf('}', open));
}

const base = block('.cc-export-tab strong,.cc-export-tab small {');
assert.ok(/white-space:\s*nowrap/.test(base), 'the export tabs no longer trim to one row; the RTL wrap below is dead weight');

const rtl = block('[dir="rtl"] .cc-export-tab strong,\n[dir="rtl"] .cc-export-tab small {');
assert.ok(/white-space:\s*normal/.test(rtl), 'an RTL export tab still trims to one row, so a long Arabic label is cut');

console.log('exportDestinationLabelWrap.verify: an RTL export tab label wraps instead of trimming');
