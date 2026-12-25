// A number and a Latin unit separated by a space reverse in an Arabic
// sentence: «10 MB» renders as "MB 10", because the space between the digits
// and the Latin letters takes the paragraph direction. Glued pairs («0.2s»)
// form one left-to-right run and stay put, so only the spaced form is a
// defect, and the fix is to isolate the pair (U+2066 ... U+2069) inside the
// dictionary value.
//
// This reads the Arabic dictionary sources rather than the rendered DOM: it
// catches the string while it is still a string, which is the only point where
// a contributor can see it without opening every panel.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const dir = new URL('./', import.meta.url);
const UNITS = ['MB', 'GB', 'KB', 'TB', 'fps', 'px', 'ms', 'Hz', 'kHz', 'dB', 'Mbps'];
const NUMBER = String.raw`(?:\{[a-zA-Z]+\}|\d+(?:\.\d+)?)`;
const RISKY = new RegExp(`${NUMBER}\\s(?:${UNITS.join('|')})\\b`);
const ENTRY = /^\s*'((?:[^'\\]|\\.)+)':\s*'((?:[^'\\]|\\.)*)',?\s*$/gm;

const offenders: string[] = [];
for (const file of readdirSync(dir)) {
  if (!file.endsWith('.ts') || file.includes('verify')) continue;
  const source = readFileSync(new URL(file, dir), 'utf8');
  for (const match of source.matchAll(ENTRY)) {
    const value = match[2];
    if (!/[\u0600-\u06FF]/.test(value)) continue;
    // Already isolated pairs are fine.
    if (/\u2066[^\u2069]*\u2069/.test(value)) continue;
    if (RISKY.test(value)) offenders.push(`${file}: ${value.slice(0, 70)}`);
  }
}

assert.deepEqual(offenders, [],
  'a number and a Latin unit must be isolated in an Arabic value, or the pair reverses');
console.log('unitIsolation.verify: no unisolated number+unit pairs in the Arabic dictionary');
