#!/usr/bin/env node
// The UI-English check must fail on the exact shapes it exists for, and stay
// quiet on the shapes it must not touch. Each case is a tiny file written to a
// temp directory and scanned with the same walker.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';

const CASES = [
  {
    name: 'ternary with two literals is copy',
    source: `export const A = ({ ok }: { ok: boolean }) => <div>{ok ? 'retryable' : 'not retryable'}</div>;\n`,
    expect: 2,
  },
  {
    name: 'rendered word is copy',
    source: `export const A = () => <div>cleanup: 3</div>;\n`,
    expect: 1,
  },
  {
    name: 'text attribute is copy',
    source: `export const A = () => <button title="Save changes">x</button>;\n`,
    expect: 1,
  },
  {
    name: 'translated copy is not',
    source: `export const A = ({ t }: { t: (k: string) => string }) => <div title={t('保存')}>{t('保存')}</div>;\n`,
    expect: 0,
  },
  {
    name: 'status comparison and class names are not copy',
    source: `export const A = ({ s }: { s: string }) => <button className={'cc-btn sm'} aria-label={s === 'failed' ? 'x' : 'y'}>ok</button>;\n`,
    expect: 0,
  },
  {
    name: 'style values are not copy',
    source: `export const A = () => <div style={{ padding: '3px 8px', fontFamily: 'Geist Mono, monospace' }} />;\n`,
    expect: 0,
  },
];

const script = new URL('./check-ui-english.mjs', import.meta.url).pathname;
let failures = 0;
for (const testCase of CASES) {
  const dir = mkdtempSync(join(tmpdir(), 'ui-english-'));
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeFileSync(join(dir, 'src', 'Probe.tsx'), testCase.source);
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  let found = 0;
  try {
    execFileSync('node', [script, dir], { encoding: 'utf8', stdio: 'pipe' });
  } catch (error) {
    const output = String(error.stdout ?? '') + String(error.stderr ?? '');
    found = (output.match(/\[(?:expression|text|aria-label|title|placeholder|alt|label|data-tip)\]/g) ?? []).length;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  if (found !== testCase.expect) {
    failures += 1;
    console.error(`  ✗ ${testCase.name}: expected ${testCase.expect} finding(s), got ${found}`);
  }
}

assert.equal(failures, 0, `${failures} case(s) behaved wrongly`);
console.log(`check-ui-english.verify: ${CASES.length} cases behave as intended`);
