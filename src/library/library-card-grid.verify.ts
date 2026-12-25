import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const modulePath = new URL('./libraryCardGrid.ts', import.meta.url);

let metrics: Record<string, number> | undefined;
try {
  const module = await import(modulePath.href);
  metrics = module.LIBRARY_CARD_GRID_METRICS as Record<string, number> | undefined;
} catch {
  // The first TDD run intentionally reaches this branch before the helper exists.
}

assert.deepEqual(metrics, {
  cardWidth: 120,
  rowHeight: 98,
  columnGap: 10,
  rowGap: 10,
  overscanRows: 1,
});

for (const file of ['./ResourceBrowser.tsx', './TemplateBrowser.tsx']) {
  const source = await readFile(new URL(file, import.meta.url), 'utf8');
  assert.match(source, /LIBRARY_CARD_GRID_METRICS/, `${file} should reuse the shared virtual-grid metrics`);
}

console.log('library-card-grid.verify: shared virtual-grid metrics are stable');

// Search is only opted into by the transition gallery; filtering keeps card identities.
const { filterTransitionResources } = await import('./transitionSearch');
const records = [
  { id: 'cross-dissolve', name: '叠化转场' },
  { id: 'plugin:pack/tr-advanced-mosaic', name: 'مُوزاييك مُتقدّم', data: { duration: 24 } },
  { id: 'whip-pan', name: '甩镜转场' },
];
const translate = (name: string) => name === '叠化转场' ? 'تلاشي متقاطع' : name;
assert.deepEqual(filterTransitionResources(records, '  ', translate), records);
assert.equal(filterTransitionResources(records, 'CROSS dissolve', translate)[0], records[0]);
assert.equal(filterTransitionResources(records, 'تلاشي', translate)[0], records[0]);
assert.equal(filterTransitionResources(records, 'موزاييك متقدم', translate)[0], records[1]);
assert.equal(filterTransitionResources(records, 'advanced mosaic', translate)[0], records[1]);
assert.equal(filterTransitionResources(records, 'whip-pan', translate)[0], records[2]);
assert.deepEqual(filterTransitionResources(records, 'unmatched', translate), []);
const panel = await readFile(new URL('./LibraryPanel.tsx', import.meta.url), 'utf8');
assert.match(panel, /searchable\s+items=\{transitionItems\}/);
console.log('transition search: stable identities, localized/name/id variants and no-match');
