// A number and a Latin unit separated by a space reverse in an Arabic
// sentence: «10 MB» renders as "MB 10", because the space between the digits
// and the Latin letters takes the paragraph direction. Glued pairs («0.2s»)
// form one left-to-right run and stay put, so only the spaced form is a
// defect, and the fix is to isolate the pair (U+2066 ... U+2069) inside the
// dictionary value.
//
// A file extension is the same failure again: ".ccproj" renders as "ccproj."
// because the leading dot is neutral and takes the paragraph direction.
//
// A bare path is the same failure in another shape: «(/media/uploads)» renders
// as "(media/uploads/)" - the leading slash jumps to the end - while a full URL
// stays intact because its scheme anchors the left-to-right run.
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

const BARE_PATH = /(^|[^A-Za-z0-9:/])\/[A-Za-z0-9._-]+/;
// A dot-led extension (.mov, .ccproj.json) that is not inside an isolate.
const DOT_EXT = /(?:^|[^A-Za-z0-9\u2066])\.[A-Za-z][A-Za-z0-9]{1,}/;

const offenders: string[] = [];
for (const file of readdirSync(dir)) {
  if (!file.endsWith('.ts') || file.includes('verify')) continue;
  const source = readFileSync(new URL(file, dir), 'utf8');
  for (const match of source.matchAll(ENTRY)) {
    const value = match[2];
    if (!/[\u0600-\u06FF]/.test(value)) continue;
    // Already isolated pairs are fine.
    if (/\u2066[^\u2069]*\u2069/.test(value)) continue;
    if (RISKY.test(value)) offenders.push(`${file}: number+unit ${value.slice(0, 70)}`);
    if (BARE_PATH.test(value)) offenders.push(`${file}: bare path ${value.slice(0, 70)}`);
    if (DOT_EXT.test(value)) offenders.push(`${file}: dot extension ${value.slice(0, 70)}`);
  }
}

assert.deepEqual(offenders, [],
  'a number+unit, a bare path or a dot-led extension must be isolated in an Arabic value');
console.log('unitIsolation.verify: no unisolated number+unit pairs, bare paths or dot extensions');
