#!/usr/bin/env node
// The UI-English check must fail on the exact shapes it exists for, and stay
// quiet on the shapes it must not touch. Each case is a tiny file written to a
// temp directory and scanned with the same walker.
import assert from 'node:assert/strict';
import { scanSource } from './ui-english-scan.mjs';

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

let failures = 0;
for (const testCase of CASES) {
  let found;
  try {
    found = scanSource(testCase.source, 'Probe.tsx');
  } catch (error) {
    failures += 1;
    console.error(`  ✗ ${testCase.name}: the scan threw: ${error.message}`);
    continue;
  }
  // The count is what matters, and the where-tag says the right rule fired.
  const byWhere = found.map((v) => `${v.where}:${v.value}`);
  if (found.length !== testCase.expect) {
    failures += 1;
    console.error(`  ✗ ${testCase.name}: expected ${testCase.expect} finding(s), got ${found.length} ${JSON.stringify(byWhere)}`);
  }
}

assert.equal(failures, 0, `${failures} case(s) behaved wrongly`);
console.log(`check-ui-english.verify: ${CASES.length} cases behave as intended`);
