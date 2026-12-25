// A new caption lane started on `black-bar`, whose font is Noto Sans SC - a
// Simplified-Chinese face. An Arabic lane therefore opened with the inspector
// naming a font that cannot draw its text; the preview and the render only
// looked right because renderStyles appends Cairo as a fallback. The lane now
// starts on an Arabic preset in an RTL page, so the font the panel names is the
// font the captions are drawn in.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ARABIC_CAPTION_TEMPLATES, captionStyleFor, defaultCaptionTemplate } from './styles';
import { newManualCaptions } from './manualCaptions';

const rtl = defaultCaptionTemplate('rtl');
assert.equal(rtl, 'ar-subtitle-bar', 'an RTL page does not start a caption lane on an Arabic preset');
assert.ok((ARABIC_CAPTION_TEMPLATES as readonly string[]).includes(rtl), `${rtl} is not one of the Arabic presets`);

const arabic = captionStyleFor(rtl);
assert.equal(arabic.fontFamily, 'Cairo', `the RTL default lane names ${arabic.fontFamily}, which does not draw Arabic`);

assert.equal(defaultCaptionTemplate('ltr'), 'black-bar', 'an LTR page changed its default caption lane');

// The default has to reach the object a new lane is actually built from.
assert.equal(newManualCaptions().template, 'black-bar', 'newManualCaptions ignores its argument');
assert.equal(newManualCaptions(rtl).template, rtl, 'newManualCaptions does not carry the requested template');

// And the call sites have to ask for the document direction, or the default
// above never reaches a user.
const panel = readFileSync(new URL('./CaptionsPanel.tsx', import.meta.url), 'utf8');
assert.ok(/newManualCaptions\(defaultCaptionTemplate\(documentDirection\(\)\)\)/.test(panel), 'the captions panel creates a lane without asking for the document direction');
const library = readFileSync(new URL('../library/LibraryPanel.tsx', import.meta.url), 'utf8');
assert.ok(/template: defaultCaptionTemplate\(documentDirection\(\)\)/.test(library), 'turning captions on from the library ignores the document direction');

console.log('captionDefaultTemplate.verify: an RTL caption lane starts on the Arabic preset');
