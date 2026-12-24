// Settings fields hold machine values: an API key, an endpoint, a model id, a
// directory. Inside the Arabic shell those must read left to right — a key typed
// into an RTL field jumps and a path reads backwards. A plain text field can hold
// JSON or prose, so it follows its own content. The MCP guide writes file paths
// into a sentence, and each one has to keep its order there too.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

const pane = read('settingsVendorPane.tsx');
assert.match(pane, /dir=\{field\.kind === 'secret' \? 'ltr' : 'auto'\}/, 'secrets read left to right, text follows its content');
assert.match(pane, /<input type="text" dir="ltr" autoComplete="off"/, 'the directory field reads left to right');

const guide = read('McpGuide.tsx');
assert.match(guide, /\(result\.paths \?\? \[\]\)\.map\(isolateLtr\)\.join\(', '\)/, 'each written path keeps its order');

console.log('settingsFieldDirection.verify: settings values keep their order in Arabic');
