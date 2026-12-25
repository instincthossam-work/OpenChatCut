// The frame-rate tiles were built as `${value} fps` and painted inside an RTL
// paragraph, so bidi put the unit first: "fps 60", "fps 30". The same dialog's
// summary line reads "30 fps", so one value appeared in two orders on one
// screen. The label is now isolated as a left-to-right run.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isolateLtr } from '../i18n/bidi';

const wrapped = isolateLtr('60 fps');
assert.equal(wrapped.codePointAt(0), 0x2066, 'isolateLtr does not open a left-to-right isolate');
assert.equal(wrapped.codePointAt(wrapped.length - 1), 0x2069, 'isolateLtr does not close the isolate');
assert.ok(wrapped.includes('60 fps'), 'isolateLtr dropped the value');

const source = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
const line = source.split('\n').find((l) => l.includes('EXPORT_FPS.map'));
assert.ok(line, 'the frame-rate control was not found');
assert.match(line, /label:\s*isolateLtr\(/, 'the frame-rate label is not isolated, so an RTL page renders it as "fps 60"');

console.log('exportFpsLabelDirection.verify: the frame-rate label keeps its number first in RTL');
