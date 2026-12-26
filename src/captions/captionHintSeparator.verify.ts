// The caption style hint joined a translated style name to its hint with a
// hardcoded Chinese fullwidth colon: "شريط الترجمة：شريط أسود…". In Arabic that
// reads as a wide, wrong-shaped colon dropped into the sentence, and no
// dictionary check could see it because the character lived in the JSX.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const CJK_PUNCT = /[\u3001\u3002\uff0c\uff1a\uff1b\uff01\uff1f\uff08\uff09\u3010\u3011]/;
const source = readFileSync(new URL('./CaptionsControls.tsx', import.meta.url), 'utf8');

const line = source.split('\n').find((l) => l.includes('cc-cap-hint'));
assert.ok(line, 'the caption style hint line was not found');
// The hint composes translated strings with separators; those separators must
// be plain punctuation, not Chinese fullwidth marks.
assert.ok(!CJK_PUNCT.test(line.replace(/t\('[^']*'\)/g, '')), `the caption hint composes its sentence with Chinese punctuation: ${line.trim().slice(0, 120)}`);
console.log('captionHintSeparator.verify: the caption hint joins its parts with plain punctuation');
