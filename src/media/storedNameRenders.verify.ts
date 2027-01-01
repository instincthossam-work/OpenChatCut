// Two more places paint a stored file name: the "clean assets" dialog lists
// uploads the server reports by name, and the background-removal toast names
// the clip it is working on. Neither name comes from the dictionary, so an
// Arabic name with a Latin extension reverses there the same way it did on the
// timeline label. Both now go through isolateFileName. Source contracts,
// because the real check is how the browser lays the row out.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

const cleanup = source('./MediaCleanupDialog.tsx');
assert.match(
  cleanup,
  /import \{ isolateFileName, isolateLtr \} from '\.\.\/i18n\/bidi';/,
  'the cleanup dialog imports the file-name isolator',
);
assert.match(cleanup, /\{isolateFileName\(f\.name\)\}<\/span>/, 'each upload row paints the isolated name');
assert.doesNotMatch(cleanup, /\{f\.name\}<\/span>/, 'no upload row paints the raw name');

const removal = source('../background-removal/BackgroundRemovalStatus.tsx');
assert.match(
  removal,
  /import \{ isolateFileName \} from '\.\.\/i18n\/bidi';/,
  'the removal toast imports the file-name isolator',
);
assert.match(removal, /\{isolateFileName\(job\.name\)\}/, 'the toast paints the isolated clip name');
assert.doesNotMatch(removal, /\{job\.name\}/, 'the toast never paints the raw clip name');

console.log('storedNameRenders.verify: cleanup rows and the removal toast isolate stored names');
