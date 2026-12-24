// The inspector tab row is a horizontal tablist. In an Arabic interface the row
// is mirrored, so ArrowRight has to move to the tab on the user's right — which
// is the previous tab — while ArrowUp/ArrowDown keep stepping through the list.
import assert from 'node:assert/strict';
import { nextInspectorTab } from './inspectorTabKeys';

const ALL = ['basic', 'video', 'audio', 'animation'] as const;

// Left-to-right: Right is forward, Left is backward, both wrapping.
assert.equal(nextInspectorTab('basic', 'ArrowRight', ALL), 'video');
assert.equal(nextInspectorTab('basic', 'ArrowLeft', ALL), 'animation');
assert.equal(nextInspectorTab('animation', 'ArrowRight', ALL), 'basic');

// Right-to-left: the same keys follow the mirrored layout.
assert.equal(nextInspectorTab('basic', 'ArrowRight', ALL, true), 'animation');
assert.equal(nextInspectorTab('basic', 'ArrowLeft', ALL, true), 'video');
assert.equal(nextInspectorTab('animation', 'ArrowLeft', ALL, true), 'basic');

// Up/Down are not affected by the layout.
assert.equal(nextInspectorTab('basic', 'ArrowDown', ALL, true), 'video');
assert.equal(nextInspectorTab('video', 'ArrowUp', ALL, true), 'basic');

// Home/End and disabled tabs.
assert.equal(nextInspectorTab('audio', 'Home', ALL, true), 'basic');
assert.equal(nextInspectorTab('basic', 'End', ALL, true), 'animation');
const withoutAudio = ALL.filter((tab) => tab !== 'audio');
assert.equal(nextInspectorTab('video', 'ArrowRight', withoutAudio), 'animation');
assert.equal(nextInspectorTab('video', 'ArrowRight', withoutAudio, true), 'basic');

// Anything else is not a navigation key.
assert.equal(nextInspectorTab('basic', 'Enter', ALL), null);
assert.equal(nextInspectorTab('basic', 'ArrowRight', []), null);

console.log('inspectorTabKeys.verify: 13 cases, arrow keys follow the interface direction');
