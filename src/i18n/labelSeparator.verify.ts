/**
 * A label joined to its value at runtime («المفضلة: test-clip.mp4») must use the
 * interface language's own colon. Chinese writes the fullwidth mark; every other
 * locale writes the ASCII one. The mark used to be typed into the template
 * literal, so Arabic and English screen readers read a Chinese colon.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ALL_LOCALES } from './locale';
import { labelSeparator } from './listJoin';

const problems: string[] = [];

for (const locale of ALL_LOCALES) {
  const mark = labelSeparator(locale);
  if (locale === 'zh') {
    if (mark !== '\uff1a') problems.push(`zh separator is ${JSON.stringify(mark)}, expected the fullwidth colon`);
  } else if (mark !== ': ') {
    problems.push(`${locale} separator is ${JSON.stringify(mark)}, expected ': '`);
  }
}
if (labelSeparator('en') !== labelSeparator('ar')) {
  problems.push('Arabic and English disagree on the label separator');
}

/** No user-facing template literal may hardcode a fullwidth colon between a value and its label. */
const ROOTS = ['src/components', 'src/media', 'src/library', 'src/editor', 'src/export', 'src/i18n'];
const SKIP = /(dict[\\/]|\.verify\.|node_modules)/;
const HARDCODED = /\}：\$\{|：\$\{/;

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (SKIP.test(full)) continue;
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx)$/.test(full)) out.push(full);
  }
  return out;
}

let scanned = 0;
for (const root of ROOTS) {
  let files: string[] = [];
  try { files = walk(root); } catch { continue; }
  for (const file of files) {
    scanned += 1;
    const lines = readFileSync(file, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (HARDCODED.test(line)) problems.push(`${file}:${i + 1}: hardcoded fullwidth colon in a composed label`);
    });
  }
}

if (problems.length) {
  for (const p of problems) console.error('labelSeparator.verify: ' + p);
  process.exit(1);
}
console.log(`labelSeparator.verify: every locale has its own colon, and ${scanned} files compose labels without a hardcoded one`);
