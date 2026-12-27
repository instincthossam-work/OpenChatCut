/**
 * A key added to the Arabic dictionary with the Chinese text copied into the
 * value passes every existing gate: the key exists, so the coverage check is
 * satisfied, and the value is not empty. The interface then shows Chinese in an
 * Arabic screen. This check refuses that.
 *
 * Product names and identifiers are not prose and are allowed to stay Latin, so
 * this only looks at values that are still identical to the Chinese key.
 *
 * The scan reads one entry per line, so it assumes every entry is a single-line
 * string with no spread and no computed key. That was checked across all four
 * dictionaries (2026-12-27): the only `...` occurrences are literal ellipses
 * inside translated strings, there are no spreads or computed keys, and no value
 * opens a quote it does not close on the same line. If a dictionary ever grows a
 * spread, this scan stops seeing those entries, so re-check that assumption
 * before trusting a green run.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('../', import.meta.url).pathname;
/** English is the source dictionary: its keys are the Chinese text and its values are English. */
const LOCALES = ['ar', 'it', 'ru'] as const;
const CJK = /[\u4e00-\u9fff]/;
const ENTRY = /^\s*'((?:[^'\\]|\\.)*)':\s*'(.*)',?\s*$/;

const problems: string[] = [];
let checked = 0;

for (const locale of LOCALES) {
  const dir = join(ROOT, locale);
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.ts') && !name.endsWith('.verify.ts'))) {
    const lines = readFileSync(join(dir, file), 'utf8').split('\n');
    lines.forEach((line, index) => {
      const match = ENTRY.exec(line);
      if (!match) return;
      const [, key, value] = match;
      if (!CJK.test(key)) return;
      checked += 1;
      if (key === value) problems.push(`${locale}/${file}:${index + 1} is still the Chinese key: ${key.slice(0, 60)}`);
    });
  }
}

if (problems.length) {
  for (const problem of problems) console.error('untranslated.verify: ' + problem);
  process.exit(1);
}
console.log(`untranslated.verify: ${checked} entries across ${LOCALES.join('/')}, none left as the Chinese key`);
