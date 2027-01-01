import assert from 'node:assert/strict';
import { isComposingKey } from './captionKeyboard';

const key = (isComposing?: boolean) => ({ nativeEvent: { isComposing } });

assert.equal(isComposingKey(key(true)), true, 'a key typed during composition is ignored');
assert.equal(isComposingKey(key(false)), false, 'a plain Enter still saves');
assert.equal(isComposingKey(key(undefined)), false, 'browsers without the flag keep working');

console.log('captionKeyboard.verify: composition-safe Enter and Escape');
