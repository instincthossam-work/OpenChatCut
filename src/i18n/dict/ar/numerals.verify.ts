// The editor draws every number with Latin digits on purpose
// (src/i18n/numberFormat.ts): a timecode, a duration and a ratio have to read
// the same way, and an Arabic system locale would otherwise swap in ١٢٣ next
// to 123. A dictionary value or a catalogue label that hardcodes Arabic-Indic
// digits breaks that promise at the one place nobody looks - a string.
//
// The second failure is the unit: «٣٥مم» glues the number to the letters with
// no space, which reads as a single word. Arabic writes the unit after a
// space, so a digit followed straight by an Arabic letter is a defect too.
//
// This reads the sources rather than the rendered DOM, so the string is caught
// while it is still a string.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dictDir = new URL('./', import.meta.url);
const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/;
const DIGIT_THEN_LETTER = /[\d\u0660-\u0669\u06F0-\u06F9][\u0621-\u064A]/;

const ENTRY = /^\s*'((?:[^'\\]|\\.)+)':\s*'((?:[^'\\]|\\.)*)',?\s*$/gm;
const offenders: string[] = [];
const scanned: string[] = [];

for (const name of readdirSync(dictDir)) {
  if (!name.endsWith('.ts') || /\.verify\.ts$/.test(name) || name === 'index.ts') continue;
  const rel = `src/i18n/dict/ar/${name}`;
  scanned.push(rel);
  const source = readFileSync(new URL(name, dictDir), 'utf8');
  for (const match of source.matchAll(ENTRY)) {
    const value = match[2] ?? '';
    if (ARABIC_INDIC.test(value)) offenders.push(`${rel}: Arabic-Indic digits in ${JSON.stringify(value)}`);
    if (DIGIT_THEN_LETTER.test(value)) offenders.push(`${rel}: unit glued to a number in ${JSON.stringify(value)}`);
  }
}

// The studio catalogue carries its Arabic labels beside the English ones, so it
// is a second Arabic surface that the dictionary scan never reaches.
const catalogPath = new URL('../../../../shared/studio-catalog.ts', import.meta.url);
const catalog = readFileSync(catalogPath, 'utf8');
scanned.push('shared/studio-catalog.ts');
for (const match of catalog.matchAll(/labelAr:\s*'((?:[^'\\]|\\.)*)'/g)) {
  const label = match[1] ?? '';
  if (ARABIC_INDIC.test(label)) offenders.push(`shared/studio-catalog.ts: Arabic-Indic digits in ${JSON.stringify(label)}`);
  if (DIGIT_THEN_LETTER.test(label)) offenders.push(`shared/studio-catalog.ts: unit glued to a number in ${JSON.stringify(label)}`);
}

assert.deepEqual(offenders, [], `Arabic labels must use Latin digits with a spaced unit:\n${offenders.join('\n')}`);
console.log(`numerals.verify: ${scanned.length} Arabic sources draw Latin digits only, units spaced`);
