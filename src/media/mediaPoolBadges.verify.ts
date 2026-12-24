// Two things on a media card are not Arabic text and must not reorder with it:
// the aspect badge ("16:9" paints as "9:16" inside an RTL paragraph) and the
// duration ("00:12" reorders the same way). Both are isolated, so the card keeps
// the value it computed. The search field follows its own text instead, so an
// English query typed into an Arabic library is not pushed right-to-left.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { durationLabel, mediaRatioLabel } from './mediaPoolFormat';
import { isolateLtr } from '../i18n/bidi';

const LRI = '\u2066';
const PDI = '\u2069';

assert.equal(mediaRatioLabel(1920, 1080), '16:9');
assert.equal(durationLabel(30 * 12, 30), '0:12');
assert.equal(durationLabel(30 * 72, 30), '1:12');

const card = readFileSync(new URL('./MediaPoolCard.tsx', import.meta.url), 'utf8');
assert.match(card, /\{isolateLtr\(aspectLabel\)\}/, 'the aspect badge is isolated');
assert.match(card, /\{isolateLtr\(durationLabel\(/, 'the duration badge is isolated');

const toolbar = readFileSync(new URL('./MediaPoolToolbar.tsx', import.meta.url), 'utf8');
assert.match(toolbar, /<input dir="auto" aria-label=\{t\('搜索素材'\)\}/, 'the media search field follows its own text');

// The isolation itself is zero-width and keeps the written order.
assert.equal(isolateLtr('16:9'), `${LRI}16:9${PDI}`);
assert.equal(isolateLtr('00:12'), `${LRI}00:12${PDI}`);


// A file size is a number and a Latin unit: "12.4 MB" paints as "MB 12.4" in RTL.
// A folder path is user text: it can be Arabic, so it gets a first-strong
// isolate rather than the left-to-right one the numeric badges use.
const panel = readFileSync(new URL('./MediaPoolPanel.tsx', import.meta.url), 'utf8');
assert.match(panel, /isolateAuto\(folderPath\(currentFolder, folders\)\)/, 'the folder breadcrumb follows its own text');
const overlays = readFileSync(new URL('./MediaPoolOverlays.tsx', import.meta.url), 'utf8');
assert.match(overlays, /isolateAuto\(folderPath\(folder, props\.folders\)\)/, 'the folder option follows its own text');
const cardSource = readFileSync(new URL('./MediaPoolCard.tsx', import.meta.url), 'utf8');
assert.match(cardSource, /isolateAuto\(asset\.name\)/, 'a file name in the favourite label follows its own text');

const cleanup = readFileSync(new URL('./MediaCleanupDialog.tsx', import.meta.url), 'utf8');
assert.match(cleanup, /\{isolateLtr\(fmtBytes\(f\.bytes\)\)\}/, 'the size cell keeps its order');
assert.match(cleanup, /size: isolateLtr\(fmtBytes\(pickedBytes\)\)/, 'the selected-size line keeps its order');

console.log('mediaPoolBadges.verify: media card values keep their order in Arabic');
