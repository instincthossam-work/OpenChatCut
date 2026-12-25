// Arabic must be offered wherever captions can be translated. The app ships an
// Arabic UI, Cairo caption presets and direction detection for Arabic text, but
// the three translation language lists only had Latin/CJK targets — an Arabic
// editor could not get Arabic subtitles. This guards all three lists.
import assert from 'node:assert/strict';
import { CAPTION_CUE_TRANSLATION_LANGS } from './captionCueMenu';
import { detectTextDirection, subtitleLineWithDirection } from './captionDirection';

const ARABIC = 'العربية';

// 1. The caption style menu drill-down (captionCueMenu-style list).
const cueLangs = CAPTION_CUE_TRANSLATION_LANGS.map((l) => l.label);
assert.ok(cueLangs.includes(ARABIC), 'cue translation menu offers Arabic');
assert.equal(new Set(cueLangs).size, cueLangs.length, 'no duplicate translation targets');

// 2. The style menu's own language buttons: read from source, since the list is a
//    module-local const that the component maps over directly.
import { readFileSync } from 'node:fs';
const styleMenu = readFileSync(new URL('./CaptionStyleMenu.tsx', import.meta.url), 'utf8');
const langsLine = styleMenu.split('\n').find((l) => l.startsWith('const CAPTION_LANGS ='));
assert.ok(langsLine, 'CAPTION_LANGS still exists');
assert.ok(langsLine!.includes(`'${ARABIC}'`), 'style menu offers Arabic');

// 3. The caption panel's bilingual second-line target.
const controls = readFileSync(new URL('./CaptionsControls.tsx', import.meta.url), 'utf8');
assert.ok(/id: 'العربية'/.test(controls), 'caption panel offers Arabic as a second-line target');

// 4. A translated Arabic line must render right-to-left, and a subtitle export
//    line must carry the RLM mark so plain-text players set an RTL paragraph.
assert.equal(detectTextDirection('مرحبا بكم في القاهرة'), 'rtl', 'Arabic translation renders RTL');
assert.equal(subtitleLineWithDirection('مرحبا بكم في القاهرة').charCodeAt(0), 0x200f, 'SRT line carries RLM');

console.log('arabicTranslationTarget.verify: Arabic offered in all three caption translation lists');
