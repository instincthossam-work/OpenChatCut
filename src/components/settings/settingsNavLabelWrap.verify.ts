// A single-line clamp on the settings category labels cut them to "…(…" next to
// their counters, which a reviewer read as broken rather than narrow: the part
// that told the categories apart was exactly the part that got cut. The label
// wraps to two lines now, and the template tiles do the same for the same
// reason (English template names lost their differentiating tail).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const styles = readFileSync(new URL('./SettingsDialog.styles.ts', import.meta.url), 'utf8');
const navLabel = styles.slice(styles.indexOf('export const navLabel'), styles.indexOf('};', styles.indexOf('export const navLabel')));
assert.ok(/WebkitLineClamp:\s*2/.test(navLabel), 'settings navLabel must clamp at two lines, not one');
assert.ok(!/whiteSpace:\s*'nowrap'/.test(navLabel), 'settings navLabel must wrap: a single nowrap line is what cut the label to an ellipsis');
assert.ok(/unicodeBidi:\s*'plaintext'/.test(navLabel), 'settings navLabel must keep unicodeBidi: plaintext so Latin vendor names do not lose their first letters in RTL');

const css = readFileSync(new URL('../../index.css', import.meta.url), 'utf8');
const tile = /\.cc-template-name\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
assert.ok(/-webkit-line-clamp:\s*2/.test(tile), '.cc-template-name must clamp at two lines so a template name keeps its differentiating tail');
assert.ok(!/white-space:\s*nowrap/.test(tile), '.cc-template-name must not be a single nowrap line');
// The tile box is a fixed 97px, so the two lines have to fit inside it: the
// thumb and the name row are sized for that, and this keeps them from drifting
// back to a layout where the second line is cut off mid-word.
const thumb = /\.cc-template-thumb\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
const meta = /\.cc-template-meta\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
const thumbH = Number(/height:\s*([\d.]+)px/.exec(thumb)?.[1] ?? 0);
const padY = (() => {
  const shorthand = /padding:\s*([^;]+)/.exec(meta)?.[1] ?? '';
  const parts = shorthand.split(/\s+/).map((v) => Number(v.replace('px', '')));
  if (parts.length === 1) return parts[0]! * 2;
  if (parts.length === 2) return parts[0]! * 2;
  return (parts[0] ?? 0) + (parts[2] ?? 0);
})();
const lineH = Number(/line-height:\s*([\d.]+)/.exec(tile)?.[1] ?? 0) * Number(/font-size:\s*([\d.]+)px/.exec(tile)?.[1] ?? 0);
assert.ok(thumbH > 0 && lineH > 0, 'could not read the template tile metrics');
assert.ok(thumbH + lineH * 2 + padY <= 97, `template tile does not fit two name lines inside its 97px box (thumb ${thumbH} + 2x${lineH} + padding ${padY})`);
console.log('settingsNavLabelWrap.verify: category labels and template names wrap to two lines');
