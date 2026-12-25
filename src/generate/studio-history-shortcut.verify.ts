import assert from 'node:assert/strict';
import {
  pickStudioHistory, resolveStudioHistoryShortcut, touchStudioHistoryOrder,
  type StudioHistoryKey,
} from './studio-history-shortcut';

const key = (over: Partial<StudioHistoryKey>): StudioHistoryKey => ({
  key: 'z', ctrlKey: true, metaKey: false, altKey: false,
  shiftKey: false, typing: false, ...over,
});

// Chords: Ctrl+Z undo, Ctrl+Shift+Z / Ctrl+Y redo, Cmd works on macOS.
assert.equal(resolveStudioHistoryShortcut(key({})), 'undo');
assert.equal(resolveStudioHistoryShortcut(key({ shiftKey: true, key: 'Z' })), 'redo');
assert.equal(resolveStudioHistoryShortcut(key({ key: 'y' })), 'redo');
assert.equal(resolveStudioHistoryShortcut(
  key({ ctrlKey: false, metaKey: true })), 'undo');
assert.equal(resolveStudioHistoryShortcut(
  key({ ctrlKey: false, metaKey: true, shiftKey: true, key: 'Z' })), 'redo');
// Arabic layout: key is not Latin, physical code still maps.
assert.equal(resolveStudioHistoryShortcut(key({ key: 'ئ', code: 'KeyZ' })), 'undo');
assert.equal(resolveStudioHistoryShortcut(
  key({ key: 'ئ', code: 'KeyZ', shiftKey: true })), 'redo');

// Not ours: typing (native text undo), Alt, no/both modifiers, other keys.
assert.equal(resolveStudioHistoryShortcut(key({ typing: true })), null);
assert.equal(resolveStudioHistoryShortcut(key({ altKey: true })), null);
assert.equal(resolveStudioHistoryShortcut(key({ ctrlKey: false })), null);
assert.equal(resolveStudioHistoryShortcut(key({ metaKey: true })), null);
assert.equal(resolveStudioHistoryShortcut(key({ key: 'x', code: 'KeyX' })), null);
assert.equal(resolveStudioHistoryShortcut(key({ key: 'y', shiftKey: true })), null);

// Touch order: most recent last, no duplicates.
let order = touchStudioHistoryOrder([], 'bulk');
order = touchStudioHistoryOrder(order, 'draft');
order = touchStudioHistoryOrder(order, 'bulk');
assert.deepEqual(order, ['draft', 'bulk']);

// Pick: most recently touched that can apply; unavailable is skipped.
const all = { bulk: true, draft: true, library: true };
assert.equal(pickStudioHistory(order, all), 'bulk');
assert.equal(pickStudioHistory(order, { ...all, bulk: false }), 'draft');
assert.equal(pickStudioHistory(order,
  { bulk: false, draft: false, library: true }), 'library');
assert.equal(pickStudioHistory([], all), 'bulk');
assert.equal(pickStudioHistory(order,
  { bulk: false, draft: false, library: false }), null);

// Mixed walk: delete scene (bulk), clear draft (draft), delete saved
// draft (library) — undo answers library, then draft, then bulk as
// each is touched by its own undo; redo replays bulk first (the last
// undone), because undo touches move it to the recent end.
let walk = touchStudioHistoryOrder(
  touchStudioHistoryOrder(touchStudioHistoryOrder([], 'bulk'), 'draft'),
  'library');
const undoable = { bulk: true, draft: true, library: true };
assert.equal(pickStudioHistory(walk, undoable), 'library');
walk = touchStudioHistoryOrder(walk, 'library');
undoable.library = false;
assert.equal(pickStudioHistory(walk, undoable), 'draft');
walk = touchStudioHistoryOrder(walk, 'draft');
undoable.draft = false;
assert.equal(pickStudioHistory(walk, undoable), 'bulk');
walk = touchStudioHistoryOrder(walk, 'bulk');
const redoable = { bulk: true, draft: true, library: true };
assert.equal(pickStudioHistory(walk, redoable), 'bulk');

console.log('studio-history-shortcut.verify: ok');
