// Export errors display localized: plain Error messages thrown in the export
// path (recovery/destination storage, FCPXML validation) reach the export
// dialog raw and are translated by displayExportFailureMessage's t() lookup,
// so every CJK string literal in src/export must exist in EN + AR — a missing
// key shows raw Chinese in the Arabic/English UI. Tab summaries render
// through t() too, so they are covered by the same scan.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EN } from '../i18n/dict/en';
import { AR } from '../i18n/dict/ar';

const CJK = /[\u3400-\u9fff]/;
const here = dirname(fileURLToPath(import.meta.url));
const keys = new Set<string>();
for (const name of readdirSync(here)) {
  if (!/\.tsx?$/.test(name) || name.includes('.verify.')) continue;
  const source = readFileSync(join(here, name), 'utf8');
  for (const match of source.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) {
    const literal = match[1]!.replace(/\\'/g, "'");
    if (CJK.test(literal)) keys.add(literal);
  }
}

assert.ok(keys.size > 0, 'export catalog scan found no CJK literals');
for (const key of keys) {
  assert.ok(key in EN, `export string missing EN translation: ${key}`);
  assert.ok(key in AR, `export string missing AR translation: ${key}`);
  assert.ok(EN[key]!.trim().length > 0 && !CJK.test(EN[key]!), `EN not clean for: ${key}`);
  assert.ok(AR[key]!.trim().length > 0 && !CJK.test(AR[key]!), `AR not clean for: ${key}`);
}

console.log(`exportErrorCatalog.verify ok: ${keys.size} export strings translated EN+AR`);
