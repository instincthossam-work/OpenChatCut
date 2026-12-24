// Guards against one Arabic label covering two different English meanings.
// Each pair below is a pair of distinct UI actions whose Arabic values must
// differ, so a user can tell them apart in menus and toolbars.
import assert from 'node:assert/strict';
import { AR } from './index';

const PAIRS: readonly (readonly [string, string, string])[] = [
  ['叠化转场', '交叉淡化', 'Cross Dissolve vs Cross Fade'],
  ['叠化转场', '叠化过渡', 'Cross Dissolve vs Cross dissolving'],
  ['生成字幕', '生成翻译', 'Generate captions vs Generate translation'],
  ['复制', '轮', 'Duplicate vs iterations'],
  ['停止', '停用', 'Stop vs Off'],
];

const problems: string[] = [];
for (const [left, right, label] of PAIRS) {
  const a = AR[left];
  const b = AR[right];
  if (!a || !b) {
    problems.push(`${label}: missing Arabic value (${left}=${a ?? '∅'}, ${right}=${b ?? '∅'})`);
    continue;
  }
  if (a === b) problems.push(`${label}: both render as “${a}”`);
}
assert.deepEqual(problems, [], problems.join('\n'));

console.log(`terminology.verify: ${PAIRS.length} distinct-meaning pairs keep distinct Arabic labels`);
