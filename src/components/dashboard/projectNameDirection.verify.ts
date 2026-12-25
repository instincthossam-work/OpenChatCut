// A project name is user text, not UI text: it must follow its own script.
// An Arabic project name in an English UI has to read right-to-left, and a
// Latin name has to stay LTR inside the Arabic UI. dir="auto" does that in one
// attribute; a hard-coded dir (or none) breaks one of the two cases.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const dashboard = read('./DashboardViews.tsx');
assert.ok(/\{project\.name\}/.test(dashboard), 'dashboard still renders the project name');
assert.ok(/dir="auto"[\s\S]{0,400}?\{project\.name\}/.test(dashboard), 'dashboard project name carries dir="auto"');

const topBar = read('../TopBar.tsx');
assert.ok(/\{projectName\}/.test(topBar), 'top bar still renders the project name');
assert.ok(/dir="auto"[\s\S]{0,400}?\{projectName\}/.test(topBar), 'top bar project title carries dir="auto"');
assert.ok(/<input autoFocus dir="auto"[^>]*value=\{draft\}/.test(topBar), 'rename input carries dir="auto"');

// No physical alignment may be reintroduced on these two surfaces.
assert.ok(!/textAlign: 'left'|textAlign: 'right'/.test(dashboard), 'dashboard name keeps no physical text-align');

console.log('projectNameDirection.verify: project names follow their own script in all three render sites');
