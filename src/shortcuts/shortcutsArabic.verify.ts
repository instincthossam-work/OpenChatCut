// The shortcuts dialog was the last surface that stayed English in Arabic: the
// catalog carries an English label and a Chinese one, and the Arabic locale fell
// through to English, so a dialog titled "اختصارات لوحة المفاتيح" listed "Play /
// Pause", "Undo", "Copy" and fifty more in English. A screenshot found it.
import assert from 'node:assert/strict';
import { SHORTCUT_CATALOG, SHORTCUT_GROUPS } from './catalog';

const ARABIC = /[\u0600-\u06ff]/;
const CJK = /[\u4e00-\u9fff]/;

for (const group of SHORTCUT_GROUPS) {
  assert.ok(group.labelAr?.trim(), `shortcut group "${group.id}" has no Arabic label`);
  assert.ok(ARABIC.test(group.labelAr), `shortcut group "${group.id}" Arabic label has no Arabic letters: ${group.labelAr}`);
}

for (const action of SHORTCUT_CATALOG) {
  assert.ok(action.labelAr?.trim(), `shortcut "${action.id}" has no Arabic label`);
  assert.ok(ARABIC.test(action.labelAr), `shortcut "${action.id}" Arabic label has no Arabic letters: ${action.labelAr}`);
  assert.ok(!CJK.test(action.labelAr), `shortcut "${action.id}" Arabic label still carries Chinese: ${action.labelAr}`);
  assert.notEqual(action.labelAr, action.label, `shortcut "${action.id}" Arabic label is the English one`);
}
console.log(`shortcutsArabic.verify: ${SHORTCUT_CATALOG.length} shortcuts and ${SHORTCUT_GROUPS.length} groups carry Arabic labels`);
