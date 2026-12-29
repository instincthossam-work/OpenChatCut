// Persist/save errors thrown in Chinese inside the storage layer surface
// verbatim in dashboard notes; displayPersistError must localize every one
// of them in EN + AR (exact and parameterized), while unknown text and
// dictionary-known recipe errors keep their previous behaviour.
import assert from 'node:assert/strict';
import { displayPersistError, PERSIST_ERROR_KEYS } from './persistError';
import { EN } from '../i18n/dict/en';
import { AR } from '../i18n/dict/ar';

const fakeT = (dict: Record<string, string>) =>
  (key: string, params?: Record<string, string | number>) =>
    (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, k: string) => String(params?.[k] ?? `{${k}}`));
const en = fakeT(EN);
const ar = fakeT(AR);
const CJK = /[\u3400-\u9fff]/;

assert.equal(PERSIST_ERROR_KEYS.length, 61);
for (const key of PERSIST_ERROR_KEYS) {
  assert.ok(key in EN, `persist error missing EN translation: ${key}`);
  assert.ok(key in AR, `persist error missing AR translation: ${key}`);
  assert.ok(EN[key]!.trim().length > 0 && !CJK.test(EN[key]!), `persist error EN not clean: ${key}`);
  assert.ok(AR[key]!.trim().length > 0 && !CJK.test(AR[key]!), `persist error AR not clean: ${key}`);
}

// Exact messages
assert.equal(displayPersistError('不是合法的 JSON 文件', ar), 'الملف ليس JSON صالحًا');
assert.equal(displayPersistError('工程不存在或已损坏', en), 'Project does not exist or is damaged');
assert.equal(
  displayPersistError('共享工程库只读（编辑器会话失效），修改未同步', ar),
  'مكتبة المشاريع المشتركة للقراءة فقط (جلسة المحرر منتهية)، فلم تُزامَن التعديلات',
);
// Parameterized messages keep their values
assert.equal(
  displayPersistError('格式不识别(需要 openchatcut-project/2)', ar),
  'صيغة غير معروفة (المطلوب openchatcut-project/2)',
);
assert.equal(
  displayPersistError('工程包媒体大小不匹配: clip.mp4', en),
  'Project-package media size mismatch: clip.mp4',
);
assert.equal(
  displayPersistError('无法确认媒体目标是否已存在 (404): /media/uploads/a.mp4', ar),
  'تعذّر التأكد مما إذا كان هدف الوسائط موجودًا (404): /media/uploads/a.mp4',
);
assert.equal(
  displayPersistError('工程包 server 媒体 rollback token 不匹配: /media/uploads/b.mp4', en),
  'Project-package server media rollback token mismatch: /media/uploads/b.mp4',
);
// Dictionary-known non-persist text still localizes via the t() fallback
assert.equal(displayPersistError('配方文件不是有效的 JSON', ar), 'ملف الوصفة ليس JSON صالحًا');
// Unknown browser/server/user text passes through untouched
assert.equal(displayPersistError('QuotaExceededError: storage full', ar), 'QuotaExceededError: storage full');
assert.equal(displayPersistError('مشروع حسام', ar), 'مشروع حسام');

console.log(`persistError.verify: ${PERSIST_ERROR_KEYS.length} persist/save errors localized in EN and AR, unknown text untouched`);
