// Runnable check: `npx tsx src/persist/version-store.check.ts`（挂 verify:persist，随 pretest 执行）。
// Round-trip versionStore named project snapshots.
// through a minimal in-memory IndexedDB shim; asserts save→list (newest-first),
// restore-shape (migrateProjectDoc-clean doc), delete, and corrupt-entry drop.
import assert from 'node:assert';

// ── tiny in-memory IndexedDB shim (enough for the kv store's get/put/delete) ──
const mem = new Map<string, unknown>();
const fire = (req: { onsuccess?: () => void; onerror?: () => void }) => setTimeout(() => req.onsuccess?.(), 0);
function makeStore() {
  return {
    get: (k: string) => { const r: any = {}; r.result = mem.get(k); fire(r); return r; },
    put: (v: unknown, k: string) => { mem.set(k, v); const r: any = {}; fire(r); return r; },
    delete: (k: string) => { mem.delete(k); const r: any = {}; fire(r); return r; },
  };
}
(globalThis as any).indexedDB = {
  open: () => {
    const req: any = { result: { transaction: () => { const tx: any = { objectStore: makeStore }; setTimeout(() => tx.oncomplete?.(), 0); return tx; } } };
    setTimeout(() => req.onsuccess?.(), 0);
    return req;
  },
};

const { listVersions, saveVersion, deleteVersion, displayVersionName, nextDeleteVersionConfirm, nextRestoreVersionConfirm } = await import('./versionStore');
const { docFromTimeline } = await import('./projectStore');
const { CURRENT_PROJECT_VERSION } = await import('../../shared/project-version');

const doc = docFromTimeline({ fps: 30, width: 1920, height: 1080, selectedId: null, items: [] } as any);

// empty before any save
assert.deepStrictEqual(await listVersions('p1'), []);

// save → list (newest-first)
const v1 = await saveVersion('p1', '第一版', doc);
await new Promise((r) => setTimeout(r, 2)); // ensure createdAt strictly increases
const v2 = await saveVersion('p1', '第二版', doc);
const listed = await listVersions('p1');
assert.strictEqual(listed.length, 2);
assert.strictEqual(listed[0].id, v2.id, 'newest first');
assert.strictEqual(listed[1].id, v1.id);

// restore-shape: doc round-trips through migrateProjectDoc cleanly
assert.strictEqual(listed[0].doc.version, CURRENT_PROJECT_VERSION);
assert.strictEqual(listed[0].doc.activeTimelineId, doc.activeTimelineId);
assert.strictEqual(listed[0].doc.timelines.length, doc.timelines.length);

// per-project isolation
assert.deepStrictEqual(await listVersions('p2'), []);

// delete
await deleteVersion('p1', v2.id);
const afterDelete = await listVersions('p1');
assert.strictEqual(afterDelete.length, 1);
assert.strictEqual(afterDelete[0].id, v1.id);

// Read-time migration is in-memory only; listing cannot rewrite legacy snapshot bytes.
const legacyVersions = [{
  id: 'legacy',
  name: '旧版本',
  createdAt: 1,
  doc: { ...doc, version: 2 },
}];
mem.set('versions:legacy', legacyVersions);
const legacyBytes = JSON.stringify(legacyVersions);
const migratedLegacy = await listVersions('legacy');
assert.strictEqual(migratedLegacy[0].doc.version, CURRENT_PROJECT_VERSION);
assert.strictEqual(JSON.stringify(mem.get('versions:legacy')), legacyBytes);

// corrupt entry dropped on load (missing name, and a doc that fails migration)
mem.set('versions:p3', [
  { id: 'ok', name: '正常', createdAt: 1, doc },
  { id: 'bad1', createdAt: 2, doc }, // missing name
  { id: 'bad2', name: '坏文档', createdAt: 3, doc: { nope: true } }, // fails migrateProjectDoc
  'not-even-an-object',
]);
const p3 = await listVersions('p3');
assert.strictEqual(p3.length, 1);
assert.strictEqual(p3[0].id, 'ok');

// two-step delete confirmation: first click arms, second click on the
// same version deletes, arming another version never deletes the first
assert.deepStrictEqual(nextDeleteVersionConfirm(null, 'a'), { armedId: 'a', shouldDelete: false });
assert.deepStrictEqual(nextDeleteVersionConfirm('a', 'a'), { armedId: null, shouldDelete: true });
assert.deepStrictEqual(nextDeleteVersionConfirm('a', 'b'), { armedId: 'b', shouldDelete: false });

// two-step restore confirmation: first click arms, second click on the
// same version restores, arming another version never restores the first
assert.deepStrictEqual(nextRestoreVersionConfirm(null, 'a'), { armedId: 'a', shouldRestore: false });
assert.deepStrictEqual(nextRestoreVersionConfirm('a', 'a'), { armedId: null, shouldRestore: true });
assert.deepStrictEqual(nextRestoreVersionConfirm('a', 'b'), { armedId: 'b', shouldRestore: false });

// default version names display localized; user-chosen names pass through
const fakeT = (key: string, params?: Record<string, string | number>) =>
  ({ '自动保存': 'حفظ تلقائي', '未命名版本': 'إصدار بدون اسم', '版本 {date}': `إصدار ${params?.date}`, 'Agent 修改前': 'قبل تعديل الوكيل', '外部 Agent 修改前': 'قبل تعديل الوكيل الخارجي', '离线编辑前自动版本': 'نسخة تلقائية قبل التحرير دون اتصال' } as Record<string, string>)[key] ?? key;
assert.strictEqual(displayVersionName('自动保存', fakeT), 'حفظ تلقائي');
assert.strictEqual(displayVersionName('未命名版本', fakeT), 'إصدار بدون اسم');
assert.strictEqual(displayVersionName('版本 12/29 06:30', fakeT), 'إصدار 12/29 06:30');
assert.strictEqual(displayVersionName('نسخة العميل', fakeT), 'نسخة العميل');
assert.strictEqual(displayVersionName('版本', fakeT), '版本', 'bare word without date is a user name');
assert.strictEqual(displayVersionName('Agent 修改前', fakeT), 'قبل تعديل الوكيل');
assert.strictEqual(displayVersionName('外部 Agent 修改前', fakeT), 'قبل تعديل الوكيل الخارجي');
assert.strictEqual(displayVersionName('离线编辑前自动版本', fakeT), 'نسخة تلقائية قبل التحرير دون اتصال');

console.log('version-store.check: ok');
