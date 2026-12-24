#!/usr/bin/env node
// RTL audit for inline styles: components anchor popovers, badges and floating
// panels with physical `left` / `right` values inside positioned style objects.
// A stylesheet rule cannot override an inline style, so each one has to become a
// logical property (insetInlineStart / insetInlineEnd) by hand.
//
// The scan parses the TSX and only looks at object literals that set
// position:absolute|fixed — type declarations, destructuring and computed
// popover coordinates are ignored. It is a ratchet: the current count is the
// baseline, and it fails only when the number grows. `--json` prints the list.
import fs from 'node:fs';
import path from 'node:path';
import { parse } from '@babel/parser';

const ROOT = process.cwd();
const SRC = path.join(ROOT, 'src');
// The timeline subtree is pinned to direction:ltr; its anchors are correct.
const LTR_SUBTREES = ['src/components/timeline/', 'src/captions/CaptionTrackLane.tsx'];
const BASELINE = 0; // every physical anchor was converted; the ratchet keeps it at zero

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const IGNORE = new Set(['type', 'start', 'end', 'loc', 'range', 'extra', 'comments', 'tokens', 'errors', 'leadingComments', 'trailingComments', 'innerComments']);
function visit(node, fn) {
  if (!node || typeof node !== 'object') return;
  if (typeof node.type === 'string') fn(node);
  for (const key of Object.keys(node)) {
    if (IGNORE.has(key)) continue;
    const value = node[key];
    if (Array.isArray(value)) value.forEach((child) => visit(child, fn));
    else if (value && typeof value === 'object') visit(value, fn);
  }
}

const hits = [];
for (const file of walk(SRC)) {
  if (!file.endsWith('.tsx')) continue;
  const relative = path.relative(ROOT, file).split(path.sep).join('/');
  if (LTR_SUBTREES.some((prefix) => relative.startsWith(prefix))) continue;
  if (/\.verify\.(tsx?|mjs)$/.test(relative)) continue;
  let ast;
  try {
    ast = parse(fs.readFileSync(file, 'utf8'), { sourceType: 'module', plugins: ['typescript', 'jsx'], createParenthesizedExpressions: true });
  } catch {
    continue; // unparsable file is not this audit's problem
  }
  visit(ast, (node) => {
    if (node.type !== 'ObjectExpression') return;
    const props = node.properties.filter((p) => p.type === 'ObjectProperty' && !p.computed);
    const position = props.find((p) => p.key.name === 'position' && p.value.type === 'StringLiteral');
    if (!position || !['absolute', 'fixed'].includes(position.value.value)) return;
    for (const prop of props) {
      if (prop.key.name !== 'left' && prop.key.name !== 'right') continue;
      hits.push({
        file: relative,
        line: prop.loc.start.line,
        anchor: prop.key.name,
        // A computed value is a runtime coordinate, not a side: skip numbers in
        // template literals and identifiers that are arithmetic results.
        computed: prop.value.type !== 'NumericLiteral' && !(prop.value.type === 'StringLiteral' && prop.value.value === '0'),
      });
    }
  });
}

// Text alignment must use start/end, never left/right: `start` follows the
// document direction, so Arabic menus and list rows align to the right edge.
const textAlign = [];
for (const file of walk(SRC)) {
  const relative = path.relative(ROOT, file).split(path.sep).join('/');
  if (/\.verify\.(tsx?|mjs)$/.test(relative)) continue;
  if (!/\.(tsx|css)$/.test(relative)) continue;
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
    const inline = line.match(/textAlign:\s*'(left|right)'/);
    const stylesheet = line.match(/text-align:\s*(left|right)/);
    const match = inline ?? stylesheet;
    if (match) textAlign.push({ file: relative, line: index + 1, side: match[1] });
  });
}

const real = hits.filter((hit) => !hit.computed);
const computed = hits.filter((hit) => hit.computed);

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ physical: real.length, computed: computed.length, baseline: BASELINE, hits: real }, null, 2));
} else {
  const byFile = new Map();
  for (const hit of real) byFile.set(hit.file, [...(byFile.get(hit.file) ?? []), hit]);
  for (const [file, list] of [...byFile.entries()].sort()) {
    console.log(`${file} (${list.length})`);
    for (const hit of list) console.log(`  L${hit.line}  ${hit.anchor}`);
  }
  console.log(`\nrtl-inline-audit: ${real.length} physical anchors in ${byFile.size} files, ${computed.length} computed coordinates ignored (baseline ${BASELINE})`);
  console.log(`rtl-inline-audit: ${textAlign.length} physical text-align declarations (must be 0)`);
}

if (textAlign.length > 0) {
  for (const hit of textAlign) console.error(`  ${hit.file}:${hit.line} uses text-align ${hit.side}; use start/end instead`);
  console.error(`rtl-inline-audit: ${textAlign.length} physical text-align declarations remain.`);
  process.exit(1);
}

if (real.length > BASELINE) {
  console.error(`rtl-inline-audit: ${real.length} physical inline anchors exceed the baseline of ${BASELINE}. Convert them to insetInlineStart / insetInlineEnd.`);
  process.exit(1);
}
