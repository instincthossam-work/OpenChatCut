// Arabic Google faces: catalogued, loadable, findable by Arabic name, and
// every GOOGLE_FONT_CATALOG family has a loader case (a catalog entry with
// no loader case throws "font loader unavailable" at export time).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  GOOGLE_FONT_CATALOG,
  isLoadableFontFamily,
  resolveCanonicalFamily,
  searchFontCatalog,
} from './googleFontCatalog';

const ARABIC_FAMILIES: ReadonlyArray<readonly [string, string]> = [
  ['Almarai', 'المراعي'],
  ['Tajawal', 'تجوال'],
  ['IBM Plex Sans Arabic', 'بليكس'],
  ['Noto Kufi Arabic', 'نوتو كوفي'],
  ['Changa', 'شانجا'],
  ['El Messiri', 'المسيري'],
  ['Amiri', 'أميري'],
  ['Rubik', 'روبيك'],
];

for (const [family, alias] of ARABIC_FAMILIES) {
  const entry = GOOGLE_FONT_CATALOG.find((f) => f.family === family);
  assert.ok(entry, `${family} in Google catalog`);
  assert.equal(entry.loadable, true, `${family} loadable`);
  assert.ok(isLoadableFontFamily(family), `${family} passes export font gate`);
  assert.equal(resolveCanonicalFamily(alias), family, `${alias} resolves to ${family}`);
  assert.ok(
    searchFontCatalog(alias).some((hit) => hit.family === family && hit.loadable),
    `search "${alias}" finds ${family}`,
  );
}

// Loader coverage for the whole catalog, not just the Arabic faces.
const loaderSource = readFileSync(new URL('./googleFonts.ts', import.meta.url), 'utf8');
for (const entry of GOOGLE_FONT_CATALOG) {
  assert.ok(
    loaderSource.includes(`case '${entry.family}':`),
    `loader case missing for catalog family ${entry.family}`,
  );
}

console.log(`arabicFonts.verify: ${ARABIC_FAMILIES.length} Arabic faces catalogued/loadable/searchable, loader covers ${GOOGLE_FONT_CATALOG.length} families`);
