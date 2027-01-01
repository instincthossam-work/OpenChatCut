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
assert.match(media, /<span className="cc-insp-muted">@ \{formatLocaleDuration\(localFrame \/ fps, 2\)\}<\/span>/, 'a keyframe time keeps its @ on the left');
assert.match(media, /<span style=\{\{ fontVariantNumeric: 'tabular-nums', display: 'inline-flex'/, 'a keyframe timecode carries its own localized unit');
assert.match(media, /<span dir="ltr" style=\{\{ opacity: 0\.8 \}\}>\{k\.magnification\.toFixed\(2\)\}×/, 'a magnification and its focal point keep their order');
assert.match(media, /\{t\('时长'\)\} <span style=\{\{ opacity: 0\.7 \}\}>\{formatLocaleDuration\(shown\.durationInFrames \/ fps, 1\)\}/, 'a duration value keeps its order beside its Arabic label');

// The auto-grade result line appends a bit depth with its range and three filter
// percentages. "10-bit" has a hyphen between a digit and a letter, and the three
// percentages are separated by slashes; both reorder inside an Arabic line.
const visual = read('InspectorVisualControls.tsx');
assert.match(visual, /isolateLtr\(`\$\{autoGrade\.selectedPreview\.bitDepth\}-bit/, 'the bit depth and its range are isolated');
assert.match(visual, /isolateLtr\(`\$\{Math\.round\(autoGrade\.selectedPreview\.filters\.brightness/, 'the filter percentages are isolated as one value');
assert.match(visual, /\{t\(p\.label\)\} <span dir="ltr" style=\{\{ opacity: 0\.7 \}\}>\{fmt\(p\.step, value\)\}<\/span>/, 'an effect parameter value keeps its order beside its Arabic label');

// The caption style rows all print their value through one element: a
// letter-spacing in px, a size in %, an opacity in %, a line height with ×.
const captions = read('CaptionInspectorControls.tsx');
assert.match(captions, /<span className="cc-insp-val" dir="ltr">\{display\}<\/span>/, 'every caption style value reads left to right');

// Two more value spans beside an Arabic label, and a rate chip in a row of them.
assert.match(media, /<span dir="ltr" style=\{\{ opacity: 0\.7 \}\}>\{mixed\?\.\('letterSpacing'\)/, 'a letter spacing keeps its px on the right');
assert.match(media, /<span dir="ltr">\{s\}×<\/span>/, 'a rate chip keeps its × on the right');

const background = read('BackgroundFillControl.tsx');
assert.match(background, /<small>\{translate\(label\)\} <span dir="ltr">\{value\}%<\/span><\/small>/, 'a background strength keeps its % on the right');

const slipPreview = readFileSync(new URL('../SlipTwoUpPreview.tsx', import.meta.url), 'utf8');
assert.match(slipPreview, /<b dir="ltr">\{frame\.toFixed/, 'a frame number reads left to right');
assert.match(slipPreview, /<small dir="ltr">\{\(frame \/ Math\.max\(1, fps\)\)\.toFixed\(2\)\}s<\/small>/, 'a slip preview time keeps its s on the right');

// The cleanup dialog reports two counts in one sentence; tCount takes one, so
// both numbers are isolated rather than left to the paragraph's direction.
const cleanup = readFileSync(new URL('../../media/MediaCleanupDialog.tsx', import.meta.url), 'utf8');
assert.match(cleanup, /t\('已删 \{ok\} 个,\{fail\} 个失败', \{ ok: isolateLtr\(String\(ok\)\), fail: isolateLtr\(String\(fail\)\) \}\)/, 'the deleted and failed counts keep their places');

// The image generator's running line carries the elapsed seconds and the step
// name, both values inside an Arabic sentence.
const generator = readFileSync(new URL('../../media/GenerateImageDialog.tsx', import.meta.url), 'utf8');
assert.match(generator, /t\('正在生成… 已用时 \{s\} 秒', \{ s: isolateLtr\(String\(seconds\)\) \}\)/, 'the elapsed seconds keep their order');
assert.match(generator, /state\.step \? ` · \$\{isolateLtr\(state\.step\)\}`/, 'the step name keeps its order');

// The transcript panel: track aliases are names people chose, durations and the
// compression figure are values.
const transcript = readFileSync(new URL('../../transcript/TranscriptPanel.tsx', import.meta.url), 'utf8');
assert.match(transcript, /<span className="cc-tx-track-alias" dir="auto">\{t\.alias\}<\/span>/, 'a track alias follows its text');
assert.match(transcript, /<span className="cc-tx-clipdur">\{formatLocaleDuration\(c\.durationInFrames \/ fps\)\}<\/span>/, 'a clip duration keeps its s on the right');
assert.match(transcript, /<span dir="ltr" style=\{\{ fontSize: 12, width: 42, textAlign: 'end' \}\}>\{compressSec\.toFixed\(2\)\}s<\/span>/, 'the compression figure keeps its s on the right');

console.log('inspectorValueDirection.verify: inspector values keep their order in Arabic');
