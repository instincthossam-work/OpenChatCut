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
import { displayExportFailureMessage, EXPORT_ERROR_KEYS } from './exportFailure';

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


// Media-issue / preflight English templates localize at display; unknown
// text collapses to the caller's generic in ar/en, stays verbatim in zh,
// and already-Arabic passes through.
const ARABIC = /[\u0600-\u06ff]/;
for (const key of EXPORT_ERROR_KEYS) {
  assert.ok(key in EN, `export error missing EN translation: ${key}`);
  assert.ok(key in AR, `export error missing AR translation: ${key}`);
  assert.ok(!CJK.test(EN[key]!), `EN not clean for: ${key}`);
  assert.ok(!CJK.test(AR[key]!), `AR not clean for: ${key}`);
  assert.ok(ARABIC.test(AR[key]!), `AR has no Arabic for: ${key}`);
}
const makeT = (dict: Record<string, string>) =>
  (key: string, params?: Record<string, string | number>) =>
    (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`));
const tAr = makeT(AR);
const tEn = makeT(EN);
const tZh = makeT({});
const issueSamples = [
  'Media item clip-1 has no source',
  'Sequence seq-1 references missing timeline tl-9',
  'Sequence seq-1 has no timeline reference',
  'Captions reference missing item clip-2',
  'Browser export cannot read local file source: file:///tmp/a.mp4',
  'Media source resolved to HTML instead of media (HTTP 200): /media/uploads/a.mp4',
  'Media source is not readable (HTTP 404): /media/uploads/a.mp4',
  'Media source is not readable: /media/uploads/a.mp4 (Failed to fetch)',
  'Media source exceeds the materialization limit: /media/uploads/big.mp4',
  'Media source could not be materialized: https://example.com/a.mp4 (socket hang up)',
  'Blob URL is not readable by the export server: blob:http://localhost/1',
  'Local file source is not mapped for export: /Users/x/a.mp4. This is a file path on disk, not a library media reference — render and export only accept the media pool (/media/uploads/…) or a materialized same-origin URL. Please re-import the asset into the media pool or relink the clip to its pool asset so the src is a /media/uploads/… path.',
  'Media source has invalid path encoding: /media/uploads/%zz.mp4',
  'Media upload name is unsafe: ../a.mp4',
  'Media upload is not readable: /media/uploads/a.mp4',
  'Media upload could not be restored: /media/uploads/a.mp4 (EACCES: denied)',
  'Media upload is missing: /media/uploads/a.mp4',
  'Media upload resolved to HTML instead of media: /media/uploads/a.mp4',
  'Restored media upload is not readable: /media/uploads/a.mp4',
  'Relative media source is not mapped for export: a.mp4',
  'Media source escapes the public directory: /../a.mp4',
  'Public or product media source is missing or unreadable: /a.mp4',
  'Export media preflight failed for 2 references: missing_source: null (Media item clip-1 has no source); unreadable: /media/uploads/a.mp4',
];
for (const raw of issueSamples) {
  const shown = displayExportFailureMessage(raw, tAr, '导出媒体不可用');
  assert.ok(ARABIC.test(shown), `not Arabic for: ${raw} -> ${shown}`);
  assert.ok(!CJK.test(shown), `CJK left for: ${raw} -> ${shown}`);
  assert.ok(!/Failed to fetch|socket hang up|EACCES/.test(shown), `raw detail left for: ${raw} -> ${shown}`);
  const shownEn = displayExportFailureMessage(raw, tEn, '导出媒体不可用');
  assert.ok(!CJK.test(shownEn), `EN CJK left for: ${raw} -> ${shownEn}`);
}
assert.equal(displayExportFailureMessage('totally unknown failure', tAr, '导出失败'), AR['导出失败']);
assert.equal(displayExportFailureMessage('totally unknown failure', tEn, '导出失败'), EN['导出失败']);
assert.equal(displayExportFailureMessage('totally unknown failure', tZh, '导出失败'), 'totally unknown failure');
assert.equal(displayExportFailureMessage('فشل جاهز', tAr, '导出失败'), 'فشل جاهز');
assert.equal(displayExportFailureMessage('totally unknown failure', tAr), 'totally unknown failure');

// Wiring: the dialog routes failure + issue messages through the mapper.
const main = readFileSync(join(here, 'ExportDialogMain.tsx'), 'utf8');
assert.ok(main.split('displayExportFailureMessage(').length - 1 >= 3,
  'ExportDialogMain lost displayExportFailureMessage wiring');

console.log(`exportErrorCatalog.verify ok: ${keys.size} export strings translated EN+AR`);
