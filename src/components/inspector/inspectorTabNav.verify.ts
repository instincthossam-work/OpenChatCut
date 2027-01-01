// Inspector tab keys: LTR walks right, RTL walks left, vertical arrows never
// change meaning, Home/End stay at the ends of the visible order.
import assert from 'node:assert/strict';
import { nextInspectorTab } from './inspectorTabNav';

const order = ['basic', 'video', 'audio', 'animation'] as const;
const all = { basic: true, video: true, audio: true, animation: true };

assert.equal(nextInspectorTab('basic', 'ArrowRight', all, 'ltr', order), 'video');
assert.equal(nextInspectorTab('basic', 'ArrowLeft', all, 'ltr', order), 'animation');
assert.equal(nextInspectorTab('basic', 'ArrowRight', all, 'rtl', order), 'animation', 'RTL: right goes back');
assert.equal(nextInspectorTab('basic', 'ArrowLeft', all, 'rtl', order), 'video', 'RTL: left goes forward');
assert.equal(nextInspectorTab('basic', 'ArrowDown', all, 'rtl', order), 'video', 'vertical stays forward');
assert.equal(nextInspectorTab('basic', 'ArrowUp', all, 'rtl', order), 'animation', 'vertical stays backward');
assert.equal(nextInspectorTab('video', 'Home', all, 'rtl', order), 'basic');
assert.equal(nextInspectorTab('video', 'End', all, 'rtl', order), 'animation');
assert.equal(nextInspectorTab('basic', 'Enter', all, 'rtl', order), null, 'other keys do nothing');

// Only available tabs take part in the walk.
const noVideo = { basic: true, video: false, audio: true, animation: true };
assert.equal(nextInspectorTab('basic', 'ArrowLeft', noVideo, 'rtl', order), 'audio');
assert.equal(nextInspectorTab('basic', 'ArrowRight', noVideo, 'ltr', order), 'audio');

console.log('inspectorTabNav.verify: tab keys follow the document direction');
