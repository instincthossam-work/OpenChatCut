// Two things a translated value can break without anyone noticing:
//
// A placeholder that goes missing. «حُذف {n} ملف» with the {n} dropped still
// reads like a sentence, and the number simply never appears; a placeholder
// that changes name throws at render. The English value is the contract, so
// the two must carry the same set.
//
// The punctuation of the sentence. Arabic writes ؟ ، ؛ where English writes
// ? , ;, and a Latin mark inside an Arabic sentence reads as a foreign
// character in the middle of the line. A double space or a space before the
// mark is the same kind of slip.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('./', import.meta.url);
const ENTRY = /^\s*'((?:[^'\\]|\\.)+)':\s*'((?:[^'\\]|\\.)*)',?\s*$/;
const PLACEHOLDER = /\{[a-zA-Z]+\}/g;

function load(folder: string): Map<string, string> {
  const values = new Map<string, string>();
  const base = new URL(folder, dir);
  for (const name of readdirSync(base)) {
    if (!name.endsWith('.ts') || /\.verify\.ts$/.test(name) || name === 'index.ts') continue;
    readFileSync(new URL(name, base), 'utf8').split('\n').forEach((line) => {
      const match = ENTRY.exec(line);
      if (match && !values.has(match[1] ?? '')) values.set(match[1] ?? '', match[2] ?? '');
    });
  }
  return values;
}

const ar = load('./');
const en = load('../en/');
const problems: string[] = [];

for (const [key, value] of ar) {
  const english = en.get(key);
  if (english !== undefined) {
    const want = [...(english.match(PLACEHOLDER) ?? [])].sort().join(',');
    const got = [...(value.match(PLACEHOLDER) ?? [])].sort().join(',');
    if (want !== got) problems.push(`${key}: placeholders ${got || '(none)'} but English has ${want || '(none)'}`);
  }
  if (!/[\u0600-\u06FF]/.test(value)) continue;
  if (/[A-Za-z\u0600-\u06FF]\?/.test(value)) problems.push(`${key}: Latin ? in an Arabic sentence`);
  if (/[\u0600-\u06FF],/.test(value)) problems.push(`${key}: Latin , in an Arabic sentence`);
  if (/[\u0600-\u06FF];/.test(value)) problems.push(`${key}: Latin ; in an Arabic sentence`);
  if (value.includes('  ')) problems.push(`${key}: double space`);
  if (/[ ]+[.,!?]/.test(value)) problems.push(`${key}: space before a mark`);
}

assert.deepEqual(problems, [], `Arabic values must keep their placeholders and their punctuation:\n${problems.join('\n')}`);
console.log(`quality.verify: ${ar.size} Arabic values keep their placeholders and use Arabic punctuation`);
