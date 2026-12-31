// A saved version carries a name the user typed: "before the Arabic pass",
// "نسخة قبل التعديل". The list must let the name keep its own direction instead
// of laying it out by the interface's.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./VersionHistory.tsx', import.meta.url), 'utf8');

assert.match(
  source,
  /<div dir="auto" style=\{\{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' \}\}>\{displayVersionName\(v\.name, t\)\}<\/div>/,
  'a saved version name follows its own text',
);
assert.match(source, /<input autoFocus dir="auto" value=\{savingName\}/, 'the name being typed follows its own text');

console.log('versionHistoryArabic.verify: a version name keeps its own direction');
