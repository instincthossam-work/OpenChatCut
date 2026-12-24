#!/usr/bin/env node
// Hard-coded English UI copy, found before a user finds it.
//
// check-i18n guards the Chinese originals: every Chinese literal must be a
// dictionary key. It cannot see the other direction — an English literal typed
// straight into a component, like `{failure.retryable ? 'retryable' : 'not
// retryable'}` or `<div>cleanup: …</div>`. That text reaches every locale
// untranslated, and only a reader notices.
//
// This check walks the JSX of every component and reports English copy that is
// not inside t()/translate(): attribute text (title, aria-label, placeholder,
// alt, label, data-tip), rendered text between tags, and string literals
// rendered through an expression. Style objects, class names, ids, data
// attributes, URLs, paths, template placeholders and code identifiers are not
// UI copy and are skipped.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { scanSource } from './ui-english-scan.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
// Optional argument: a directory to scan instead of this repo.
const TARGET = process.argv[2] ? process.argv[2] : ROOT;
const SRC = join(TARGET, 'src');

function files(dir) {
  const found = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) { found.push(...files(path)); continue; }
    if (!entry.endsWith('.tsx')) continue;
    if (entry.includes('.verify.') || entry.includes('.test.')) continue;
    found.push(path);
  }
  return found;
}

const violations = [];
for (const path of files(SRC)) {
  const source = readFileSync(path, 'utf8');
  try {
    violations.push(...scanSource(source, relative(TARGET, path)));
  } catch (error) {
    console.error(`check-ui-english: could not parse ${relative(TARGET, path)}: ${error.message}`);
    process.exitCode = 1;
  }
}

if (violations.length) {
  console.error(`check-ui-english: ${violations.length} hard-coded English UI string(s):`);
  for (const v of violations) console.error(`  ${v.file}:${v.line}  [${v.where}]  ${JSON.stringify(v.value)}`);
  console.error('\nWrap the copy in t() with a dictionary entry, or add the value to ALLOW if it is a brand or format token.');
  process.exitCode = 1;
} else {
  console.log('check-ui-english: no hard-coded English UI copy found');
}
