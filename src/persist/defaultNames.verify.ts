// Stored default names (owned style / template / duplicated project) are
// created in Chinese or with an English [Copy] prefix; their display
// helpers must localize them in EN + AR while user-chosen names pass
// through untouched (same pattern as displayVersionName).
import assert from 'node:assert/strict';
import { displayOwnedStyleName } from './ownedStyleStore';
import { displayProjectName } from './projectName';
import { EN } from '../i18n/dict/en';
import { AR } from '../i18n/dict/ar';
import enTemplatesData from '../i18n/dict/en/templates-data';
import arTemplatesData from '../i18n/dict/ar/templates-data';

const fakeT = (dict: Record<string, string>) =>
  (key: string, params?: Record<string, string | number>) =>
    (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`));
const en = fakeT(EN);
const ar = fakeT(AR);

assert.equal(displayOwnedStyleName('未命名风格', ar), 'نمط بدون اسم');
assert.equal(displayOwnedStyleName('未命名风格 (3)', ar), 'نمط بدون اسم (3)');
assert.equal(displayOwnedStyleName('未命名风格', en), 'Unnamed style');
assert.equal(displayOwnedStyleName('ستايل حسام', ar), 'ستايل حسام');
assert.equal(displayOwnedStyleName('未命名风格 خاص', ar), '未命名风格 خاص');

assert.equal(displayProjectName('[Copy] أثر مشرق', ar), '[نسخة] أثر مشرق');
assert.equal(displayProjectName('[Copy] [Copy] أثر مشرق', ar), '[نسخة] [نسخة] أثر مشرق');
assert.equal(displayProjectName('[Copy] 工程', ar), '[نسخة] مشروع');
assert.equal(displayProjectName('[Copy] 工程', en), '[Copy] Project');
assert.equal(displayProjectName('مشروعي', ar), 'مشروعي');
assert.equal(displayProjectName('[Copy]', ar), '[Copy]');

assert.equal(arTemplatesData['未命名模板'], 'قالب بدون اسم');
assert.equal(enTemplatesData['未命名模板'], 'Unnamed template');
console.log('defaultNames.verify: stored default style/template/project names localize in EN and AR, user names untouched');
