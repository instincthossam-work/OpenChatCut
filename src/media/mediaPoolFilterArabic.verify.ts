import assert from 'node:assert/strict';
import type { MediaAsset } from '../editor/types';
import { setLocale } from '../i18n/locale';
import { filterMediaAssets } from './mediaPoolFilter';

const asset = (id: string, name: string, kind: MediaAsset['kind'] = 'video'): MediaAsset => ({
  id,
  name,
  kind,
  src: `/media/uploads/${id}`,
  durationInFrames: 120,
  sourceRevision: 'rev-1',
});

const named = (...names: string[]) => names.map((name, index) => asset(`asset-${index}`, name));
const run = (assets: MediaAsset[], query: string, sort: 'newest' | 'name' = 'newest') => (
  filterMediaAssets({ assets, query, semanticResults: null, currentFolderId: undefined, type: 'all', favoritesOnly: false, sort })
);

// A phone keyboard writes احمد where the filename carries أحمد.
assert.deepEqual(
  run(named('أحمد.png', 'تقرير-2026.mp4'), 'احمد').visible.map((item) => item.name),
  ['أحمد.png'],
  'a plain-alef query finds the hamza spelling',
);

// Arabic-Indic digits and the ASCII ones are the same number.
assert.deepEqual(
  run(named('٣ ملفات.pdf', 'ملف.pdf'), '3').visible.map((item) => item.name),
  ['٣ ملفات.pdf'],
  'an ASCII digit finds an Arabic-Indic digit',
);

// Harakat and tatweel do not decide a match.
assert.deepEqual(
  run(named('مُحَمَّد.jpg', 'محـــمد.jpg'), 'محمد').visible.length,
  2,
  'the same name written with and without marks both match',
);

// A spaced query still finds a hyphenated, punctuated filename.
assert.deepEqual(
  run(named('تقرير-2026.mp4', 'تقرير-2025.mp4'), 'تقرير 2026').visible.map((item) => item.name),
  ['تقرير-2026.mp4'],
);

// An empty query keeps the whole library.
assert.equal(run(named('أحمد.png', 'ملف.pdf'), '').visible.length, 2);

setLocale('ar');
const mixed = named('zz.mp4', 'أحمد.mp4', 'B.mp4', 'ي.mp4', '1.mp4');
const arabicOrder = run(mixed, '', 'name').visible.map((item) => item.name);
assert.deepEqual(
  arabicOrder,
  [...mixed].map((item) => item.name).toSorted((left, right) => left.localeCompare(right, 'ar')),
  'the name sort uses the Arabic collation while the interface is Arabic',
);
assert.ok(
  arabicOrder.indexOf('أحمد.mp4') < arabicOrder.indexOf('B.mp4'),
  'Arabic names sort ahead of Latin ones for an Arabic reader',
);
setLocale('en');
const englishOrder = run(mixed, '', 'name').visible.map((item) => item.name);
assert.ok(
  englishOrder.indexOf('B.mp4') < englishOrder.indexOf('أحمد.mp4'),
  'the same names sort the other way once the interface is English',
);

console.log('mediaPoolFilterArabic.verify: Arabic queries match across spellings, names sort by locale');
