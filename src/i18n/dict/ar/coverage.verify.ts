// Arabic dictionary coverage: every AR key must exist in EN (no orphan keys
// from a renamed Chinese original), placeholders must survive translation,
// and core chrome (topbar/editor) must be fully translated — the rest may
// fall back to English until translated.
import assert from 'node:assert/strict';
import { AR } from './index';
import { EN } from '../en';
import arTopbar from './topbar';
import enTopbar from '../en/topbar';
import arEditor from './editor';
import enEditor from '../en/editor';

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
for (const [key, value] of Object.entries(AR)) {
  assert.ok(key in EN, `AR key not in EN (orphan): ${key}`);
  assert.ok(value.trim().length > 0, `AR value empty for: ${key}`);
  assert.equal(placeholders(value), placeholders(EN[key]!), `placeholder mismatch for: ${key}`);
}
for (const [name, ar, en] of [['topbar', arTopbar, enTopbar], ['editor', arEditor, enEditor]] as const) {
  for (const key of Object.keys(en)) assert.ok(key in ar, `${name} missing Arabic for: ${key}`);
}
const covered = Object.keys(AR).filter((k) => k in EN).length;
console.log(`ar coverage.verify: ${covered}/${Object.keys(EN).length} EN keys translated to Arabic, no orphans, placeholders intact`);
