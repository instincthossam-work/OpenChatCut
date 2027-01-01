// The wordmark is an inline SVG with two tspans positioned in user units. In an
// RTL document the <text> inherits direction: rtl, so "Chat Cut" laid itself out
// leftwards from its x and the mark rendered as "OPEN" plus a clipped glyph in
// the Arabic UI. A screenshot found it; this keeps it fixed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('./icons.tsx', import.meta.url), 'utf8');
const start = source.indexOf('export function OpenChatCutWordmark');
assert.ok(start > 0, 'OpenChatCutWordmark not found in icons.tsx');
const body = source.slice(start, source.indexOf('</svg>', start));

assert.ok(/direction:\s*'ltr'/.test(body), 'the wordmark svg must set direction: ltr so the page direction cannot reach its text');
assert.ok(/direction="ltr"/.test(body), 'the wordmark <text> must carry direction="ltr"');
assert.ok(/unicodeBidi="isolate"/.test(body), 'the wordmark <text> must isolate, or a bidi context can still reorder the tspans');
console.log('brandWordmark.verify: the wordmark renders left to right whatever the page direction');
