// The composer's @ reference menu lists stored names: media-pool assets,
// library templates and timeline clips. Those names come from the file system,
// not from the dictionary, so an Arabic name with a Latin extension reverses
// when the row paints it ("mp4.مقطع عربي" instead of "مقطع عربي.mp4"). Every
// name that reaches a row in that menu goes through isolateFileName. These are
// source contracts because the real check is how the browser lays the row out.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { isolateFileName } from '../../i18n/bidi';

const composer = readFileSync(new URL('./ChatComposer.tsx', import.meta.url), 'utf8');

assert.match(
  composer,
  /import \{ isolateFileName \} from '\.\.\/\.\.\/i18n\/bidi';/,
  'the composer imports the file-name isolator',
);
assert.doesNotMatch(composer, /label: r\.name,/, 'no reference label carries a raw stored name');
assert.equal(
  composer.match(/label: isolateFileName\(r\.name\)/g)?.length,
  3,
  'the asset, template and per-track reference lists all isolate the name',
);
assert.match(composer, /\{isolateFileName\(r\.name\)\}<\/span>/, 'the reference row paints the isolated name');
assert.doesNotMatch(composer, /\{r\.name\}<\/span>/, 'no reference row paints the raw name');

// The behaviour behind the contract: the Arabic stem is one run and the Latin
// extension is pinned to its left, so the dot lands where a reader expects it.
const FSI = '\u2068';
const PDI = '\u2069';
const LRI = '\u2066';
assert.equal(isolateFileName('مقطع عربي.mp4'), `${FSI}مقطع عربي${PDI}${LRI}.mp4${PDI}`);
assert.equal(isolateFileName('intro.mp4'), `${FSI}intro.mp4${PDI}`, 'a Latin name stays one run');

console.log('composerRefNameIsolation.verify: reference menu names are isolated');
