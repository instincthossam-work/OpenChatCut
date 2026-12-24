// Static RTL audit for src/index.css.
//
// The UI mirrors through `document.dir` (see src/i18n/locale.ts), but a mirrored
// attribute only flips what the browser lays out itself. Declarations written
// with physical edges — border-right, margin-left, left:, text-align:left — do
// not flip, so every shell surface needs either a logical property or a
// `[dir="rtl"]` counterpart. This script finds the ones that still do not.
//
// Exempt by design:
//   - `.cc-timeline*` and its track heads — time flows left to right even in
//     Arabic (index.css pins it with `[dir="rtl"] .cc-timeline { direction: ltr }`),
//     so their sticky left edges are already correct.
//   - `@keyframes` steps — animation geometry, not reading direction.
//   - any block whose selector already starts with `[dir="rtl"]` — that IS the
//     counterpart; its target selector counts as mirrored.
//
// Usage: node scripts/rtl-audit.verify.mjs [--check] [--json]
//   --check  exit 1 when the number of unmirrored declarations grows past
//            BASELINE, so a new physical edge cannot land without a mirror.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS_PATH = path.join(ROOT, 'src', 'index.css');

/** Unmirrored physical declarations we accept today. Lower it, never raise it. */
const BASELINE = 109;

const PHYSICAL = [
  /^border-(left|right)(-|$)/,
  /^margin-(left|right)$/,
  /^padding-(left|right)$/,
  /^(left|right)$/,
  /^text-align$/,
  /^border-(top|bottom)-(left|right)-radius$/,
  /^float$/,
];

function isPhysical(prop, value) {
  if (!PHYSICAL.some((re) => re.test(prop))) return false;
  if (prop === 'text-align') return value === 'left' || value === 'right';
  if (prop === 'float') return value === 'left' || value === 'right';
  return true;
}

/** Split the stylesheet into blocks, remembering @media/@keyframes context. */
function blocks(css) {
  const out = [];
  const stack = [];
  let selector = '';
  let declStart = 0;
  for (let i = 0; i < css.length; i += 1) {
    const ch = css[i];
    if (ch === '{') {
      const head = css.slice(declStart, i).trim();
      stack.push({ head, isAt: head.startsWith('@'), at: head.split(/\s/)[0] });
      if (!head.startsWith('@')) {
        out.push({ selector: head, body: '', depth: stack.length, inKeyframes: stack.some((f) => f.at === '@keyframes') });
        // remember where this declaration block's body starts
        selector = head;
      }
      declStart = i + 1;
    } else if (ch === '}') {
      const frame = stack[stack.length - 1];
      if (frame && !frame.isAt) {
        const body = css.slice(declStart, i);
        const last = out[out.length - 1];
        if (last && last.selector === frame.head && last.body === '') last.body = body;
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
      if (at < 0) return null;
      return { prop: part.slice(0, at).trim(), value: part.slice(at + 1).trim() };
    })
    .filter(Boolean);
}

// Comments would otherwise be captured as part of the following selector.
const css = readFileSync(CSS_PATH, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const all = blocks(css).filter((block) => block.body && !block.inKeyframes);

const mirroredTargets = new Set();
for (const block of all) {
  if (!block.selector.includes('[dir="rtl"]')) continue;
  for (const part of block.selector.split(',')) {
    const target = part.replace('[dir="rtl"]', '').trim();
    if (!target) continue;
    // `[dir="rtl"] :is(.a, .b)` mirrors both .a and .b.
    const grouped = /^:is\(([\s\S]*)\)$/.exec(target);
    if (grouped) {
      for (const inner of grouped[1].split(',')) {
        const one = inner.trim();
        if (one) mirroredTargets.add(one);
      }
      continue;
    }
    mirroredTargets.add(target);
  }
}

const offenders = [];
for (const block of all) {
  if (block.selector.includes('[dir="rtl"]')) continue;
  if (block.selector.includes('.cc-timeline')) continue;
  if (block.selector.includes('.cc-track-head') || block.selector.includes('.cc-ruler-head')) continue;
  const found = declarations(block.body).filter((decl) => isPhysical(decl.prop, decl.value));
  if (found.length === 0) continue;
  const selectors = block.selector.split(',').map((s) => s.trim());
  const mirrored = selectors.every((s) => mirroredTargets.has(s));
  if (mirrored) continue;
  for (const decl of found) offenders.push({ selector: block.selector.trim(), prop: decl.prop, value: decl.value });
}

const byProp = new Map();
for (const item of offenders) byProp.set(item.prop, (byProp.get(item.prop) ?? 0) + 1);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ count: offenders.length, mirrored: mirroredTargets.size, byProp: Object.fromEntries(byProp), offenders }, null, 2));
} else {
  console.log(`rtl-audit: ${offenders.length} unmirrored physical declarations, ${mirroredTargets.size} mirrored selectors`);
  for (const [prop, count] of [...byProp].sort((a, b) => b[1] - a[1])) console.log(`  ${prop.padEnd(22)} ${count}`);
  const top = new Map();
  for (const item of offenders) top.set(item.selector, (top.get(item.selector) ?? 0) + 1);
  for (const [selector, count] of [...top].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`  ${String(count).padStart(2)}× ${selector}`);
}

if (process.argv.includes('--check') && offenders.length > BASELINE) {
  console.error(`rtl-audit: ${offenders.length} unmirrored declarations exceed the baseline of ${BASELINE}`);
  process.exit(1);
}
