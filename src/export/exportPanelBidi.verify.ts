// The export panel prints values that are not Arabic prose: a bitrate with a Latin
// unit, a file size, a time range, a filesystem path. Inside an Arabic paragraph
// each of those reorders, so they are isolated or pinned. The draft name is the
// opposite case: it is user prose and follows its own text.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isolateLtr } from '../i18n/bidi';

const LRI = '\u2066';
const PDI = '\u2069';

const read = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

assert.match(read('ExportBitrateControl.tsx'), /value: isolateLtr\(\(resolvedBps \/ 1_000_000\)\.toFixed\(1\)\)/, 'the bitrate value keeps its order');
assert.match(read('ExportDialogFooter.tsx'), /size: isolateLtr\(formatBytes\(progress\.outputSize\)\)/, 'the file size keeps its order');
assert.match(read('ExportDialogParts.tsx'), /isolateLtr\(`\$\{issue\.startSeconds\.toFixed\(2\)\}–/, 'the QA time range keeps its order');

const tabs = read('ExportDialogTabs.tsx');
assert.match(tabs, /<input className="cc-export-select" dir="auto" value=\{draftName\}/, 'the draft name follows its own text');
assert.match(tabs, /<input className="cc-export-select" dir="ltr" placeholder="~\/Movies/, 'the path field stays left-to-right');

// The isolation is zero-width and keeps the written order.
assert.equal(isolateLtr('24.0'), `${LRI}24.0${PDI}`);
assert.equal(isolateLtr('1.20–3.45s'), `${LRI}1.20–3.45s${PDI}`);
assert.equal(isolateLtr('12.4 MB'), `${LRI}12.4 MB${PDI}`);

console.log('exportPanelBidi.verify: export values keep their order in Arabic');
