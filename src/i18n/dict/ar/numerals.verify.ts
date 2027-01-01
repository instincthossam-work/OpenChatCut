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

// A key written twice in one file is not a translation at all: the later copy
// silently wins and nobody notices which text the UI will show. Three of these
// turned up in CI across two files, so they are checked here from now on.
const dupes: string[] = [];
for (const name of readdirSync(dictDir)) {
  if (!name.endsWith('.ts') || /\.verify\.ts$/.test(name) || name === 'index.ts') continue;
  const source = readFileSync(new URL(name, dictDir), 'utf8');
  const seen = new Set<string>();
  for (const match of source.matchAll(ENTRY)) {
    const key = match[1] ?? '';
    if (seen.has(key)) dupes.push(`src/i18n/dict/ar/${name}: duplicate key ${JSON.stringify(key)}`);
    seen.add(key);
  }
}
assert.deepEqual(dupes, [], `An Arabic dictionary key may appear only once per file:\n${dupes.join('\n')}`);

// A duration carries the same promise in another shape: the Arabic interface
// writes «4.0ث», so a Latin `s` glued to a number or a placeholder is an English
// leak that only shows in a rendered panel. The plural forms were already
// written that way; these were the ones that were not.
const LATIN_SECONDS = /(?:\{[a-zA-Z]+\}|\d)s\b/;
const leaks: string[] = [];
for (const name of readdirSync(dictDir)) {
  if (!name.endsWith('.ts') || /\.verify\.ts$/.test(name) || name === 'index.ts') continue;
  const source = readFileSync(new URL(name, dictDir), 'utf8');
  for (const match of source.matchAll(ENTRY)) {
    const value = match[2] ?? '';
    if (LATIN_SECONDS.test(value)) leaks.push(`src/i18n/dict/ar/${name}: Latin seconds in ${JSON.stringify(value)}`);
  }
}
assert.deepEqual(leaks, [], `Arabic durations carry «ث», not a Latin s:\n${leaks.join('\n')}`);

// The renderer is the other half: a panel that prints `{seconds}s` bypasses the
// dictionary entirely, so the unit has to come from the locale formatter.
const localeSource = readFileSync(new URL('../../locale.ts', import.meta.url), 'utf8');
assert.match(localeSource, /export function formatLocaleDuration\(/, 'a locale duration formatter exists');
assert.match(localeSource, /current === 'ar' \? ' ث' : 's'/, 'the formatter writes «ث» for Arabic and «s» otherwise');
// Arabic takes a space before the unit: glued, the unit is an RTL run beside an
// LTR number and the paragraph paints it first ("ث4.0" instead of "4.0 ث").
assert.match(localeSource, /\$\{seconds\.toFixed\(digits\)\}\$\{current === 'ar' \? ' ث'/, 'the Arabic unit is spaced off the number');
const transcript = readFileSync(new URL('../../../transcript/TranscriptPanel.tsx', import.meta.url), 'utf8');
assert.match(transcript, /formatLocaleDuration\(c\.durationInFrames \/ fps\)/, 'the transcript prints durations in the UI language');
assert.doesNotMatch(transcript, /\.toFixed\(1\)\}s</, 'no panel hardcodes a Latin seconds suffix');

// The inspector prints frame positions and durations the same way, and it had
// four hardcoded Latin seconds suffixes. It is checked with the same rule.
const inspectorMedia = readFileSync(new URL('../../../components/inspector/InspectorMediaControls.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(inspectorMedia, /\.toFixed\([12]\)\}s/, 'the inspector prints durations in the UI language');

// The sound library is the second renderer of the same value: a sound's length
// is «1.3ث» in Arabic, and a minute or more stays a neutral timecode.
// The sequences panel and the nested-sequence tooltip print a duration too, and
// both carried a Latin seconds suffix until it was caught from a screenshot.
const sequencesPanel = readFileSync(new URL('../../../library/LibraryPanel.tsx', import.meta.url), 'utf8');
assert.match(sequencesPanel, /formatLocaleDuration\(option\.durationInFrames \/ fps\)/, 'a sequence length carries the UI unit');
assert.doesNotMatch(sequencesPanel, /toFixed\(1\)\}s/, 'no sequence length hardcodes a Latin seconds suffix');
const trackLane = readFileSync(new URL('../../../components/timeline/TrackLane.tsx', import.meta.url), 'utf8');
assert.doesNotMatch(trackLane, /toFixed\(1\)\}s`/, 'the nested-sequence tooltip carries the UI unit');

const soundLibrary = readFileSync(new URL('../../../audio/soundLibrary.ts', import.meta.url), 'utf8');
assert.match(soundLibrary, /formatLocaleDuration\(seconds, 1\)/, 'sound durations carry the UI unit');
assert.doesNotMatch(soundLibrary, /toFixed\(1\)\}s/, 'no sound length hardcodes a Latin seconds suffix');
console.log(`numerals.verify: ${scanned.length} Arabic sources draw Latin digits only, units spaced, durations carry «ث»`);
