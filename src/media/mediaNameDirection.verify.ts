// Asset names are user data, not UI copy: an Arabic file name must read
// right-to-left and an English one left-to-right, whatever the interface
// language is. dir="auto" lets the browser decide from the name itself.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync('src/media/MediaPoolCard.tsx', 'utf8');
const nameElement = source.match(/<button className="cc-asset-name"[^>]*>/);

assert.ok(nameElement, 'the asset name must render as a .cc-asset-name button');
assert.match(nameElement[0], /dir="auto"/, 'the asset name must carry dir="auto" so file names follow their own script');

// The timeline is LTR by design; track labels must not start reordering it.
const trackHead = fs.readFileSync('src/components/timeline/TrackHead.tsx', 'utf8');
assert.ok(!/dir="auto"/.test(trackHead), 'track heads live in the LTR timeline and must not set dir="auto"');

console.log('mediaNameDirection.verify: asset names follow their own script, timeline labels stay LTR');
