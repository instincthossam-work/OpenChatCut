import assert from 'node:assert/strict';
import { clauseSeparator, joinList, listSeparator } from './listJoin';

assert.equal(joinList(['أ', 'ب', 'ج'], 'ar'), 'أ، ب، ج', 'Arabic joins a list with the Arabic comma and a space');
assert.equal(joinList(['a', 'b'], 'en'), 'a, b', 'English joins with a comma and a space');
assert.equal(joinList(['a', 'b'], 'it'), 'a, b');
assert.equal(joinList(['а', 'б'], 'ru'), 'а, б');
assert.equal(joinList(['甲', '乙'], 'zh'), '甲、乙', 'Chinese keeps its own enumeration mark');

assert.equal(clauseSeparator('ar'), '؛ ', 'Arabic clauses end with the Arabic semicolon');
assert.equal(clauseSeparator('en'), '; ');
assert.equal(clauseSeparator('zh'), '；');

// No locale leaks the Chinese enumeration mark to a reader of another language.
for (const locale of ['en', 'it', 'ru', 'ar'] as const) {
  assert.ok(!joinList(['x', 'y'], locale).includes('\u3001'), `no 、 in ${locale}`);
  assert.ok(!clauseSeparator(locale).includes('\uff1b'), `no ； in ${locale}`);
}

console.log('listJoin.verify: every locale joins its own lists');
