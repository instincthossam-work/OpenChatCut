// Shortcut action/group names render through localizedCatalogText with the
// Arabic label carried in the catalog (labelAr): every entry must have a real
// Arabic name, or the Arabic UI falls back to English. The dictionary cannot
// hold these — several labelZh keys collide with entries of another meaning
// (复制 = "duplicate" in the dict, but the Mod+C action is "copy").
import assert from 'node:assert/strict';
import { SHORTCUT_CATALOG, SHORTCUT_GROUPS } from './catalog';
import { localizedCatalogText } from '../i18n/locale';

const ARABIC = /[\u0600-\u06FF]/;
const CJK = /[\u4E00-\u9FFF]/;

assert.equal(SHORTCUT_CATALOG.length, 56, 'catalog keeps 56 actions');
assert.equal(SHORTCUT_GROUPS.length, 6, 'catalog keeps 6 groups');
for (const entry of [...SHORTCUT_GROUPS, ...SHORTCUT_CATALOG]) {
  assert.ok(entry.labelAr.trim(), `missing Arabic label: ${entry.id}`);
  assert.match(entry.labelAr, ARABIC, `Arabic label has no Arabic script: ${entry.id}`);
  assert.doesNotMatch(entry.labelAr, CJK, `Arabic label leaks Chinese: ${entry.id}`);
  assert.equal(
    localizedCatalogText(entry.label, entry.labelZh, 'ar', entry.labelAr),
    entry.labelAr,
    `Arabic UI shows the Arabic label: ${entry.id}`,
  );
  assert.equal(
    localizedCatalogText(entry.label, entry.labelZh, 'en', entry.labelAr),
    entry.label,
    `English UI keeps the English label: ${entry.id}`,
  );
  assert.equal(
    localizedCatalogText(entry.label, entry.labelZh, 'zh', entry.labelAr),
    entry.labelZh,
    `Chinese UI keeps the Chinese label: ${entry.id}`,
  );
}
// Copy and duplicate are different actions and must not share an Arabic name.
const byId = Object.fromEntries(SHORTCUT_CATALOG.map((a) => [a.id, a]));
assert.notEqual(byId.copy.labelAr, byId.duplicate.labelAr, 'copy ≠ duplicate in Arabic');

console.log(`catalog-i18n.verify: ${SHORTCUT_CATALOG.length} actions + ${SHORTCUT_GROUPS.length} groups have Arabic labels`);
