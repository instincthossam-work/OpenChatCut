/**
 * A key added to the Arabic dictionary with the Chinese text copied into the
 * value passes every existing gate: the key exists, so the coverage check is
 * satisfied, and the value is not empty. The interface then shows Chinese in an
 * Arabic screen. This check refuses that.
 *
 * Product names and identifiers are not prose and are allowed to stay Latin, so
 * this only looks at values that are still identical to the Chinese key.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = new URL('.', import.meta.url).pathname;
const CJK = /[\u4e00-\u9fff]/;
const ENTRY = /^\s*'((?:[^'\\]|\\.)*)':\s*'(.*)',?\s*$/;

const problems: string[] = [];
let checked = 0;

for (const file of readdirSync(DIR).filter((name) => name.endsWith('.ts') && !name.endsWith('.verify.ts'))) {
  const lines = readFileSync(join(DIR, file), 'utf8').split('\n');
  lines.forEach((line, index) => {
    const match = ENTRY.exec(line);
    if (!match) return;
    const [, key, value] = match;
    if (!CJK.test(key)) return;
    checked += 1;
    if (key === value) problems.push(`${file}:${index + 1} is still the Chinese key: ${key.slice(0, 60)}`);
  });
}

if (problems.length) {
  for (const problem of problems) console.error('untranslated.verify: ' + problem);
  process.exit(1);
}
console.log(`untranslated.verify: ${checked} Arabic entries, none left as the Chinese key`);
