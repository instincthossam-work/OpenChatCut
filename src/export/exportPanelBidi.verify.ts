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

const bitrateSource = read('ExportBitrateControl.tsx');
assert.match(bitrateSource, /t\('预计视频码率：\{value\} Mbps', \{ value: \(resolvedBps \/ 1_000_000\)\.toFixed\(1\) \}\)/, 'the bitrate value keeps its order');
// The isolation sits in the Arabic value, once: the component must not wrap it again.
assert.doesNotMatch(bitrateSource, /isolateLtr/, 'the bitrate value is isolated once, in the Arabic dictionary');
const arExportPanel = readFileSync(new URL('../i18n/dict/ar/exportPanel.ts', import.meta.url), 'utf8');
assert.match(arExportPanel, /'预计视频码率：\{value\} Mbps': 'معدل بت الفيديو التقديري: \u2066\{value\} Mbps\u2069'/, 'the Arabic bitrate value isolates the number');
assert.match(read('ExportDialogFooter.tsx'), /size: isolateLtr\(formatBytes\(progress\.outputSize\)\)/, 'the file size keeps its order');
assert.match(read('ExportDialogParts.tsx'), /isolateLtr\(`\$\{issue\.startSeconds\.toFixed\(2\)\}–/, 'the QA time range keeps its order');

const tabs = read('ExportDialogTabs.tsx');
assert.match(tabs, /<input className="cc-export-select" dir="auto" value=\{draftName\}/, 'the draft name follows its own text');
assert.match(tabs, /<input className="cc-export-select" dir="ltr" placeholder="~\/Movies/, 'the path field stays left-to-right');

// The isolation is zero-width and keeps the written order.
assert.equal(isolateLtr('24.0'), `${LRI}24.0${PDI}`);
assert.equal(isolateLtr('1.20–3.45s'), `${LRI}1.20–3.45s${PDI}`);
assert.equal(isolateLtr('12.4 MB'), `${LRI}12.4 MB${PDI}`);

// The progress footer prints its percentage beside the phase label, and the
// queue row prints a job name, a phase and a percentage. A percentage is a
// number with a neutral sign after it, so it takes its own box; a job name is a
// file name the user chose, so it follows its own text; a phase is an enum the
// code writes, so it is isolated.
const footer = read('ExportDialogFooter.tsx');
assert.match(footer, /<strong>\{label\}<\/strong><span dir="ltr">\{progress\.percent\}%<\/span>/, 'the progress percentage keeps its sign on the right');
assert.match(footer, /busy \? <span dir="ltr">\{`\$\{progress\?\.percent \?\? 0\}%`\}<\/span>/, 'the busy button percentage keeps its sign on the right');

const main = read('ExportDialogMain.tsx');
assert.match(main, /\{isolateAuto\(job\.label\)\} · \{phaseLabel\(job\.progress\.phase, t\)\} · <span dir="ltr">\{job\.progress\.percent\}%<\/span>/, 'a queue row keeps each part in its own order');

// The footer's video summary mixes Latin codec names with translated words, so
// each part is isolated by its own nature rather than the line as a whole.
const model = read('useExportDialogModel.ts');
assert.match(model, /isolateAuto\(codecLabel\)/, 'a codec name follows its own text');
assert.match(model, /isolateLtr\(`\$\{video\.dimensions\.width\}×\$\{video\.dimensions\.height\}`\)/, 'a canvas size keeps its order');
assert.match(model, /isolateLtr\(`\$\{video\.fps\} fps`\)/, 'a frame rate keeps its order');
assert.match(model, /isolateAuto\(rateLabel\)/, 'a translated rate word follows its own text');

// The destination bar shows a folder path, which is a value: a path laid out by
// the paragraph's direction reads backwards, and a reader copies it wrong.
const destinationBar = read('ExportDestinationBar.tsx');
assert.match(destinationBar, /<span dir="ltr">\{destination\.label\}<\/span>/, 'the chosen folder path keeps its order');

console.log('exportPanelBidi.verify: export values keep their order in Arabic');
