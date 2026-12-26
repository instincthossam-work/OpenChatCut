// The export dialog's tab strip is data, not JSX: EXPORT_TABS carries Chinese
// literals that the dialog renders through t(). One of those summaries shipped
// as a bare literal, so the Arabic export list showed "CapCut / 剪映" even
// though every dictionary key was covered — coverage checks only see keys, and
// this table's values are not keys until t() resolves them.
//
// This pins the contract: every label and every summary in the table is a key
// the Arabic dictionary translates, and neither locale leaves Chinese in the
// value it renders.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AR } from '../i18n/dict/ar';
import { EN } from '../i18n/dict/en';

const source = readFileSync(new URL('./useExportDialogModel.ts', import.meta.url), 'utf8');
const start = source.indexOf('export const EXPORT_TABS');
assert.ok(start > 0, 'EXPORT_TABS not found in useExportDialogModel.ts');
const table = source.slice(start, source.indexOf('] as const', start));
const entries = [...table.matchAll(/\{\s*key: '([^']+)',\s*label: '([^']+)',\s*summary: '([^']+)'/g)]
  .map((m) => ({ key: m[1]!, label: m[2]!, summary: m[3]! }));
assert.equal(entries.length, 6, `expected 6 export tabs, parsed ${entries.length}`);

const CJK = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/;
for (const entry of entries) {
  for (const field of ['label', 'summary'] as const) {
    const original = entry[field];
    // A literal that is already Latin (MP4 / WebM, SRT / TXT) needs no entry.
    // One that carries Chinese must be a key the dictionary translates, or the
    // dialog renders the Chinese as-is — which is what 剪映 did in Arabic.
    if (CJK.test(original)) {
      assert.ok(original in AR, `export tab "${entry.key}" ${field} "${original}" has no Arabic entry — it would render its Chinese original`);
      assert.ok(original in EN, `export tab "${entry.key}" ${field} "${original}" has no EN entry — it would render its Chinese original`);
    }
    for (const [name, dict] of [['ar', AR], ['en', EN]] as const) {
      const rendered = dict[original] ?? original;
      assert.ok(!CJK.test(rendered), `${name} export tab "${entry.key}" ${field} still shows Chinese: ${rendered}`);
    }
  }
}

// Both places that render the table must resolve it through t(). The header was
// fixed first and the tab strip was not, which is how the same 剪映 stayed on
// screen after the dictionary already had the entry.
for (const file of ['ExportDialogMain.tsx', 'ExportDialogShell.tsx']) {
  const src = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
  const bare = /\{\s*(?:entry|activeTab|tab)\.(?:label|summary)\s*\}/.exec(src);
  assert.equal(bare, null, `${file} renders ${bare?.[0]} without t() — a Chinese table value reaches the screen`);
}

console.log(`exportTabs.verify: ${entries.length} export tabs, no Chinese left in any label or summary`);
