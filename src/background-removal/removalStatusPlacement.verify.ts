// The background-removal status card is a bottom toast. It was anchored with a
// physical `right: 16`, which in the Arabic layout is where the chat panel and
// its composer live, so a running job put a 300px card over the composer. The
// card is centred like the app's other toast now, which leaves the composer
// alone in both directions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./BackgroundRemovalStatus.tsx', import.meta.url), 'utf8');
const style = source.slice(source.indexOf('role="status"'), source.indexOf('zIndex: 1000'));
assert.ok(!/right:\s*16/.test(style), 'the removal status card must not anchor to a physical right edge: that corner is the chat panel in RTL');
assert.ok(/left:\s*'50%'/.test(style) && /translateX\(-50%\)/.test(style), 'the removal status card must be centred horizontally');
console.log('removalStatusPlacement.verify: the removal status card sits bottom-centre, clear of the chat composer');
