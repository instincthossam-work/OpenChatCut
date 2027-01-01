// A file whose content changed while its stat data (mtime, size, inode) still
// matches the index is invisible to git status and git diff: a same-length edit
// that preserves the timestamp disappears from every diff, and the next commit
// carries whatever the index already had. That silence cost this repo two CI
// cycles — the extension packs were generated from MSA sources git never
// received, and only CI's drift guard noticed. This compares each tracked
// file's bytes against the blob hash the index records, so the loss is loud
// where it happens. No allowlist: a generated file that drifts from its
// committed copy is exactly the case that must fail here.
// node scripts/indexTruth.verify.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

const listing = execFileSync('git', ['ls-files', '-s', '-z'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 256 * 1024 * 1024,
});
const entries = listing
  .split('\0')
  .filter(Boolean)
  .map((line) => {
    const tab = line.indexOf('\t');
    const [mode, hash] = line.slice(0, tab).split(' ');
    return { mode, hash, path: line.slice(tab + 1) };
  });
assert.ok(entries.length > 100, `expected a populated index, found ${entries.length} entries`);

/** The hash git stores in the index for these bytes. */
const blobHash = (bytes) =>
  createHash('sha1').update(Buffer.from(`blob ${bytes.length}\0`, 'utf8')).update(bytes).digest('hex');

/**
 * A Windows checkout may hand back CRLF for a text file. That is a checkout
 * difference, not a lost edit, so a CRLF-normalized hash that matches the index
 * counts as clean. Only text is normalized: a binary file is full of 0x0D bytes
 * and rewriting them would report every asset in the repo.
 */
const looksText = (bytes) => !bytes.subarray(0, 8000).includes(0);
const crlfToLf = (bytes) => Buffer.from(bytes.toString('binary').replace(/\r\n/g, '\n'), 'binary');

const missing = [];
const differing = [];
for (const entry of entries) {
  // A submodule's index entry names a commit, not a blob.
  if (entry.mode === '160000') continue;
  let bytes;
  try {
    bytes = readFileSync(join(root, entry.path));
  } catch {
    missing.push(entry.path);
    continue;
  }
  if (blobHash(bytes) === entry.hash) continue;
  if (looksText(bytes) && blobHash(crlfToLf(bytes)) === entry.hash) continue;
  differing.push(entry.path);
}

assert.deepEqual(
  missing,
  [],
  `tracked files are missing from the working tree — restore them or record the removal:\n  ${missing.join('\n  ')}`,
);
// Only the invisible case is this guard's business. A file that differs and
// that git already lists as modified is a normal uncommitted edit: git is right
// there, and reporting it would make the check cry wolf on every working tree.
const listedByGit = new Set(
  execFileSync('git', ['diff-files', '--name-only', '-z'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean),
);
const invisible = differing.filter((path) => !listedByGit.has(path));
assert.deepEqual(
  invisible,
  [],
  'these files hold different bytes than the index records while git reports them unchanged '
    + '(a same-length edit that kept the file\'s stat data, so no diff shows it). Touch the file so git '
    + `re-reads it, then commit its content or restore it:\n  ${invisible.join('\n  ')}`,
);

console.log(`indexTruth.verify: ${entries.length} tracked files match the index`);
