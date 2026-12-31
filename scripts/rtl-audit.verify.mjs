// Static RTL audit.
//
// The UI mirrors through `document.dir` (see src/i18n/locale.ts), but a mirrored
// attribute only flips what the browser lays out itself. Declarations written
// with physical edges — border-right, margin-left, left:, text-align:left — do
// not flip, so every shell surface needs either a logical property or a
// `[dir="rtl"]` counterpart. This script finds the ones that still do not, in
// every stylesheet and in the components' inline styles.
//
// Exempt by design:
//   - `.cc-timeline*`, `.cc-track-head`, `.cc-ruler-head` — time flows left to
//     right even in Arabic (index.css pins it with
//     `[dir="rtl"] .cc-timeline { direction: ltr }`), so their sticky left edges
//     are already correct.
//   - `@keyframes` steps — animation geometry, not reading direction.
//   - any block whose selector already starts with `[dir="rtl"]` — that IS the
//     counterpart; its target selector counts as mirrored, per stylesheet.
//
// Usage: node scripts/rtl-audit.verify.mjs [--check] [--json]
//   --check  exit 1 when either count grows past its baseline, so a new physical
//            edge cannot land without a mirror.
//   --json   emit the full offender lists.

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

/** Unmirrored physical declarations we accept today. Lower it, never raise it. */
const BASELINE = 0;

/** Inline physical styles we accept today. Lower it, never raise it. */
// The inline scan also reads a literal left/right edge. Eight remain, and each
// one is physical on purpose:
//   - a virtual-list row pinned at left with width:100% (SoundBrowser,
//     TemplateBrowser): the edge cannot move a full-width row;
//   - the caption render template (renderStyles) draws into the video frame,
//     which is a physical canvas, not a reading direction;
//   - a safe-zone guide line in SafeZoneOverlay is measured against the frame;
//   - the two popovers that follow the pointer (MusicAnalysisBadge,
//     ReviewCommentsButton) keep their first guess in the same shape as the
//     state they recompute into. The review popover also opens at x=-274 in
//     Arabic at 1600px wide, a positioning defect of its own that is recorded
//     in the Issue; its edge stays physical until that is settled.
// Everything else is logical now, and the gate refuses a new one.
const INLINE_BASELINE = 8;

const PHYSICAL = [
  /^border-(left|right)(-|$)/,
  /^margin-(left|right)$/,
  /^padding-(left|right)$/,
  /^(left|right)$/,
  /^text-align$/,
  /^border-(top|bottom)-(left|right)-radius$/,
  /^border-radius$/,
  /^float$/,
];

// `.cc-clip-*` and `.cc-caption-track*` sit inside the timeline, whose
// direction is pinned to ltr, so their logical side resolves to the same edge.
const LTR_ISLAND = ['.cc-timeline', '.cc-track-head', '.cc-ruler-head', '.cc-clip-', '.cc-caption-track'];

// Physical edges that are right as written:
//   - macOS draws the traffic lights in the window's left corner whatever the
//     document direction, and the titlebar reserves room for them there.
//   - a tick glyph is drawn inside a fixed-size checkbox, so it moves with the
//     box, not with the reading direction.
const EXEMPT_SELECTORS = [
  '.cc-window-controls', '.cc-window-control-glyph', '.cc-window-titlebar--mac',
  '.cc-widget-check::after', '.cc-proposal-check-ui::after',
];

/**
 * An offset that cannot be mirrored and therefore needs no counterpart:
 *   - a block that pins BOTH left and right with the same value stretches the
 *     box instead of choosing a side (`left:0; right:0`);
 *   - `left: 50%` together with a `translate…(…50%)` is a centred box — flipping
 *     the inset without also flipping the transform would push it off centre.
 */
function directionNeutral(block, decls, decl) {
  if (decl.prop !== 'left' && decl.prop !== 'right') return false;
  const left = decls.find((d) => d.prop === 'left');
  const right = decls.find((d) => d.prop === 'right');
  if (left && right && left.value === right.value) return true;
  if (/translate(?:X|3d)?\([^)]*50%/.test(block.body) && (left?.value === '50%' || right?.value === '50%')) return true;
  return false;
}

function isPhysical(prop, value) {
  // A progress bar grows from its transform-origin: `left` is a physical edge
  // written as a value, so the bar fills from the wrong side in RTL.
  if (prop === 'transform-origin' && /\b(left|right)\b/.test(value)) return true;
  // A fill gradient that starts `to right` grows away from the start edge in
  // RTL; the mirrored rule has to say `to left`.
  if (/^background(-image)?$/.test(prop) && /gradient\(\s*to\s+(left|right)\b/.test(value)) return true;
  if (!PHYSICAL.some((re) => re.test(prop))) return false;
  if (prop === 'text-align') return value === 'left' || value === 'right';
  if (prop === 'float') return value === 'left' || value === 'right';
  if (prop === 'border-radius') {
    // `5px 0 0 5px` puts the rounded corners on one side only: physical.
    const parts = value.split(/\s+/).filter((part) => part && part !== '/');
    if (parts.length <= 1) return false;
    if (parts.length === 2) return parts[0] !== parts[1];
    return !(parts[0] === parts[1] && parts[1] === parts[2] && parts[2] === parts[3]);
  }
  return true;
}

function walk(dir, test, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      walk(full, test, out);
    } else if (test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

/** Split a stylesheet into blocks, remembering @media/@keyframes context. */
function blocks(css) {
  const out = [];
  const stack = [];
  let declStart = 0;
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === '{') {
      const head = css.slice(declStart, i).trim();
      stack.push({ head, isAt: head.startsWith('@'), at: head.split(/\s/)[0] });
      if (!head.startsWith('@')) {
        out.push({ selector: head, body: '', inKeyframes: stack.some((f) => f.at === '@keyframes') });
      }
      declStart = i + 1;
    } else if (ch === '}') {
      const frame = stack[stack.length - 1];
      if (frame && !frame.isAt) {
        const last = out[out.length - 1];
        if (last && last.selector === frame.head && last.body === '') last.body = css.slice(declStart, i);
      }
      stack.pop();
      declStart = i + 1;
    } else if (ch === ';' && stack.length === 0) {
      declStart = i + 1;
    }
  }
  return out;
}

function declarations(body) {
  return body
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const at = part.indexOf(':');
      return at < 0 ? null : { prop: part.slice(0, at).trim(), value: part.slice(at + 1).trim() };
    })
    .filter(Boolean);
}

/** Base properties an Arabic declaration overrides (left <-> right, etc.). */
function covers(decl) {
  // One pass, one callback: a NUL sentinel did the same job but a literal
  // control character in the source is a lint error, and rightly so.
  const swap = (prop) => prop.replace(/\b(left|right)\b/, (side) => (side === 'left' ? 'right' : 'left'));
  if (decl.prop === 'text-align') {
    if (decl.value === 'right') return ['text-align'];
    if (decl.value === 'left') return ['text-align'];
    return [];
  }
  if (decl.prop === 'border-radius') return ['border-radius'];
  return [decl.prop, swap(decl.prop)];
}

function scanStylesheet(file) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  // Comments would otherwise be captured as part of the following selector.
  const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const all = blocks(css).filter((block) => block.body && !block.inKeyframes);

  // Mirrors are tracked per (selector, property): an Arabic block that only
  // flips a border does not excuse the same selector's margin.
  const mirroredDecls = new Set();
  const mirroredTargets = new Set();
  for (const block of all) {
    if (!block.selector.includes('[dir="rtl"]')) continue;
    const targets = [];
    for (const part of block.selector.split(',')) {
      const target = part.replace('[dir="rtl"]', '').trim();
      if (!target) continue;
      // `[dir="rtl"] :is(.a, .b)` mirrors both .a and .b.
      const grouped = /^:is\(([\s\S]*)\)$/.exec(target);
      if (grouped) {
        for (const inner of grouped[1].split(',')) {
          const one = inner.trim();
          if (one) targets.push(one);
        }
        continue;
      }
      targets.push(target);
    }
    for (const target of targets) {
      mirroredTargets.add(target);
      for (const decl of declarations(block.body)) {
        for (const covered of covers(decl)) mirroredDecls.add(`${target}|${covered}`);
      }
    }
  }

  const offenders = [];
  for (const block of all) {
    if (block.selector.includes('[dir="rtl"]')) continue;
    if (LTR_ISLAND.some((skip) => block.selector.includes(skip))) continue;
    if (EXEMPT_SELECTORS.some((skip) => block.selector.includes(skip))) continue;
    const decls = declarations(block.body);
    const found = decls.filter((decl) => isPhysical(decl.prop, decl.value));
    if (found.length === 0) continue;
    const selectors = block.selector.split(',').map((s) => s.trim());
    for (const decl of found) {
      if (directionNeutral(block, decls, decl)) continue;
      if (selectors.every((s) => mirroredDecls.has(`${s}|${decl.prop}`))) continue;
      offenders.push({ file: rel, selector: block.selector.trim(), prop: decl.prop });
    }
  }
  return { offenders, mirrored: mirroredTargets.size };
}

const stylesheets = walk(SRC, (name) => name.endsWith('.css'));
const offenders = [];
let mirrored = 0;
for (const file of stylesheets) {
  const result = scanStylesheet(file);
  offenders.push(...result.offenders);
  mirrored += result.mirrored;
}

// ── inline styles in components ─────────────────────────────────────────────
// A physical edge written inline cannot be mirrored by any stylesheet rule, so
// it has to be logical (`marginInlineStart`) or direction-aware in the code.
// A literal edge in an inline style pins a popover or a badge to one side;
// a computed one (position.left) follows the pointer, and 50% centres.
const INLINE_PROPS = /\b(marginLeft|marginRight|paddingLeft|paddingRight|borderLeft|borderRight|borderTopLeftRadius|borderTopRightRadius|borderBottomLeftRadius|borderBottomRightRadius)\s*:|textAlign\s*:\s*['"](left|right)['"]|\b(left|right)\s*:\s*(?:[0-9]+|'(?!50%)[0-9.]+(?:px|%)')(?!\s*\})/g;
// One file is named here instead of being inferred from its extension: a real
// inline style that someone later moves into a .ts module must still be caught,
// so "no JSX" is not a reason to skip a file. This module stores each
// platform's safe area as data (`safeArea: { bottom: 0.18, right: 0.12 }`);
// mirroring those numbers would move that platform's own chrome, not ours.
const INLINE_SKIP_DIRS = ['components/timeline', 'editor', 'i18n/dict'];
const INLINE_SKIP_FILE = /\.(verify|check)\.(ts|tsx)$/;
const INLINE_PHYSICAL_OK = /rtl-audit:\s*physical/;
const INLINE_ALLOWLIST = new Map([
  ['src/export/platformPresets.ts', 'platform safe areas are geometry data, never applied as a style'],
]);

const inlineOffenders = [];
for (const file of walk(SRC, (name) => /\.tsx?$/.test(name) && !INLINE_SKIP_FILE.test(name))) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (INLINE_SKIP_DIRS.some((skip) => rel.includes(`/${skip}/`))) continue;
  const source = readFileSync(file, 'utf8');
  if (INLINE_ALLOWLIST.has(rel)) continue;
  source.split('\n').forEach((line, index) => {
    // A physical edge that is genuinely physical - a platform's own safe area
    // drawn on the video, which never mirrors - says so at the site, so the
    // exception is visible where it applies instead of hidden in a list.
    if (INLINE_PHYSICAL_OK.test(line)) return;
    INLINE_PROPS.lastIndex = 0;
    const match = INLINE_PROPS.exec(line);
    if (!match) return;
    // A pair that pins both edges (left and right on one line) is symmetric:
    // it spans the box and mirrors to itself.
    if (/\bleft\s*:/.test(line) && /\bright\s*:/.test(line)) return;
    const prop = match[1] ?? (match[2] ? `textAlign:${match[2]}` : `inset:${match[3]}`);
    inlineOffenders.push({ file: rel, line: index + 1, prop });
  });
}

const byProp = new Map();
for (const item of offenders) byProp.set(item.prop, (byProp.get(item.prop) ?? 0) + 1);
const byFile = new Map();
for (const item of offenders) byFile.set(item.file, (byFile.get(item.file) ?? 0) + 1);
const inlineByFile = new Map();
for (const item of inlineOffenders) inlineByFile.set(item.file, (inlineByFile.get(item.file) ?? 0) + 1);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({
    count: offenders.length,
    inlineCount: inlineOffenders.length,
    stylesheets: stylesheets.length,
    mirrored,
    byProp: Object.fromEntries(byProp),
    offenders,
    inline: inlineOffenders,
  }, null, 2));
} else {
  console.log(`rtl-audit: ${offenders.length} unmirrored physical declarations in ${stylesheets.length} stylesheets, ${mirrored} mirrored selectors`);
  for (const [prop, count] of [...byProp].sort((a, b) => b[1] - a[1])) console.log(`  ${prop.padEnd(22)} ${count}`);
  for (const [file, count] of [...byFile].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`  ${String(count).padStart(3)}× ${file}`);
  console.log(`rtl-audit: ${inlineOffenders.length} inline physical styles in components`);
  for (const [file, count] of [...inlineByFile].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(`  ${String(count).padStart(3)}× ${file}`);
}

let failed = false;
if (process.argv.includes('--check') && offenders.length > BASELINE) {
  console.error(`rtl-audit: ${offenders.length} unmirrored declarations exceed the baseline of ${BASELINE}`);
  failed = true;
}
if (process.argv.includes('--check') && inlineOffenders.length > INLINE_BASELINE) {
  console.error(`rtl-audit: ${inlineOffenders.length} inline physical styles exceed the baseline of ${INLINE_BASELINE}`);
  failed = true;
}
if (failed) process.exit(1);
