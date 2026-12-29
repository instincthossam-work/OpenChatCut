// The media pool folder prompt: an empty field does nothing, a slash is
// refused with the locale's message when the prompt rejects it, and a good
// name is trimmed before it reaches the folder operation.
import assert from 'node:assert/strict';
import { promptSubmitDecision } from './useMediaPoolPrompt';

const t = (key: string) => (key === '名称不能包含 /' ? 'الاسم لا يمكن أن يحتوي على /' : key);

assert.deepEqual(promptSubmitDecision('   ', { rejectSlash: true }, t), { kind: 'ignore' }, 'an empty field is ignored');
assert.deepEqual(promptSubmitDecision('أي شيء', null, t), { kind: 'ignore' }, 'a submit with no open prompt is ignored');
assert.deepEqual(
  promptSubmitDecision('a/b', { rejectSlash: true }, t),
  { kind: 'error', message: 'الاسم لا يمكن أن يحتوي على /' },
  'a slash is refused with the locale message',
);
assert.deepEqual(
  promptSubmitDecision('  مجلد تجريبي  ', { rejectSlash: true }, t),
  { kind: 'submit', value: 'مجلد تجريبي' },
  'a good name is trimmed and handed over',
);
assert.deepEqual(
  promptSubmitDecision('a/b', { rejectSlash: false }, t),
  { kind: 'submit', value: 'a/b' },
  'a prompt that allows slashes passes them through',
);
console.log('useMediaPoolPrompt.verify: the folder prompt ignores empties, refuses slashes and trims names');
