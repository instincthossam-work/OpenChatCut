// The inspector prints numbers with a unit glued to them: 1.25×, 1.50s, a frame
// range "120–180f", a focal point "(50,40)". None of those tokens has a strong
// right-to-left character, so inside an Arabic panel the paragraph decides where
// the parts land: the × and the – are neutral and take the paragraph direction,
// which paints "×1.25" and reverses a frame range into "180–120".
//
// The value owns its element in every one of these cases, so the element takes
// dir="ltr". A label beside it stays in the panel's own direction.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

const scalar = read('ScalarControl.tsx');
assert.match(scalar, /className="cc-insp-number"\n        dir="ltr"/, 'the number input reads left to right while it is being edited');
assert.match(scalar, /className="cc-insp-scalar"\n      dir="ltr"/, 'the formatted value button reads left to right');

const slip = read('InspectorSlipControl.tsx');
assert.match(slip, /<span className="cc-insp-muted" dir="ltr" style=\{\{ fontVariantNumeric: 'tabular-nums' \}\}>/, 'a frame range keeps its start on the left');
assert.match(slip, /<span className="cc-insp-val" dir="ltr">\{displayedRate\.toFixed\(2\)\}×<\/span>/, 'a rate keeps its × on the right');

const media = read('InspectorMediaControls.tsx');
assert.match(media, /<span dir="ltr" style=\{\{ opacity: 0\.7 \}\}>\{mixed\?\.\('lineHeight'\)/, 'a line height keeps its × on the right');
assert.match(media, /<span className="cc-insp-muted" dir="ltr">@ \{\(localFrame \/ fps\)\.toFixed\(2\)\}s<\/span>/, 'a keyframe time keeps its @ on the left');
assert.match(media, /<span dir="ltr" style=\{\{ fontVariantNumeric: 'tabular-nums'/, 'a keyframe timecode reads left to right');
assert.match(media, /<span dir="ltr" style=\{\{ opacity: 0\.8 \}\}>\{k\.magnification\.toFixed\(2\)\}×/, 'a magnification and its focal point keep their order');
assert.match(media, /\{t\('时长'\)\} <span dir="ltr" style=\{\{ opacity: 0\.7 \}\}>/, 'a duration value keeps its order beside its Arabic label');

console.log('inspectorValueDirection.verify: inspector values keep their order in Arabic');
