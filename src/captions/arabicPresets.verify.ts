// Arabic caption presets: Cairo (bundled, offline), Arabic display names in
// every locale, translated hints, joined letters, and the short-form looks the
// presets promise (stroke, keyword box, karaoke color, subtitle bar).
import assert from 'node:assert/strict';
import { EN } from '../i18n/dict/en';
import { IT } from '../i18n/dict/it';
import { RU } from '../i18n/dict/ru';
import { isLoadableFontFamily } from '../fonts/googleFontCatalog';
import { findLocalFont } from '../fonts/localFonts';
import { collectReferencedFonts } from '../fonts/projectFonts';
import { ARABIC_CAPTION_TEMPLATES, CAPTION_STYLE_BY_ID, CAPTION_STYLES, captionStyleFor } from './styles';
import type { TimelineState } from '../editor/types';

const ARABIC = /^[\u0600-\u06FF\s]+$/;
const presets = ARABIC_CAPTION_TEMPLATES.map((id) => CAPTION_STYLE_BY_ID[id]);

assert.ok(presets.length >= 4 && presets.length <= 6, 'four to six Arabic presets');
assert.equal(new Set(CAPTION_STYLES.map((style) => style.id)).size, CAPTION_STYLES.length, 'ids are unique');
assert.ok(findLocalFont('Cairo'), 'Cairo is bundled offline');
assert.ok(isLoadableFontFamily('Cairo'), 'the export font gate loads Cairo');

for (const preset of presets) {
  const at = `preset ${preset.id}`;
  assert.ok(preset, `${preset.id} is registered`);
  assert.equal(captionStyleFor(preset.id).id, preset.id, `${at} resolves as a template`);
  assert.equal(preset.fontFamily, 'Cairo', `${at} uses Cairo`);
  // The UI shows t(labelZh): an Arabic name with no dictionary entry renders verbatim in every locale.
  assert.match(preset.labelZh, ARABIC, `${at} has an Arabic display name`);
  for (const [locale, dict] of [['en', EN], ['it', IT], ['ru', RU]] as const) {
    assert.equal(dict[preset.labelZh], undefined, `${at}: ${locale} must not rename the Arabic name`);
    assert.ok(dict[preset.hint], `${at}: ${locale} translates the hint`);
  }
  assert.ok(!preset.letterSpacing, `${at}: letter spacing would break Arabic joining`);
  assert.ok((preset.lineHeight ?? 0) >= 1.35, `${at}: room for Arabic ascenders/descenders`);
  assert.ok(preset.direction === undefined, `${at}: direction auto-detects so Latin lines still read LTR`);
  const state = {
    items: [], tracks: [], captions: { enabled: true, template: preset.id, pacing: 'phrase' },
  } as unknown as TimelineState;
  assert.ok(collectReferencedFonts(state).includes('Cairo'), `${at}: export preloads Cairo`);
}

assert.ok(presets.some((preset) => preset.strokeWidth >= 5 && preset.fontWeight >= 900), 'bold Cairo with a heavy stroke');
assert.ok(presets.some((preset) => preset.highlightBackground && !preset.wholeLine), 'highlighted keyword box');
assert.ok(presets.some((preset) => !preset.highlightBackground && preset.highlightColor !== preset.color), 'karaoke word color');
assert.ok(presets.some((preset) => preset.wholeLine && preset.background), 'subtitle bar');

console.log(`arabicPresets.verify: ${presets.length} Cairo presets with Arabic names ok`);
