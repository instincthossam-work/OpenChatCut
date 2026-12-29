// A stored failure record keeps its target path as text. Records written before
// the path went through the dictionary carry the default destination's key as
// the folder name, so reading it back has to translate that prefix.
import assert from 'node:assert/strict';
import { DEFAULT_EXPORT_DESTINATION, translateTargetPathPrefix } from './exportDestinationModel';

const key = DEFAULT_EXPORT_DESTINATION.label;
const dict: Record<string, string> = { [key]: 'تنزيلات المتصفح' };
const t = (k: string) => dict[k] ?? k;

assert.equal(translateTargetPathPrefix(`${key}/مشروع.mp4`, t), 'تنزيلات المتصفح/مشروع.mp4');
// A path that already reads in the target language is left alone.
assert.equal(translateTargetPathPrefix('تنزيلات المتصفح/مشروع.mp4', t), 'تنزيلات المتصفح/مشروع.mp4');
// A chosen folder is not touched.
assert.equal(translateTargetPathPrefix('/home/me/Exports/مشروع.mp4', t), '/home/me/Exports/مشروع.mp4');

console.log('translateTargetPathPrefix.verify: only the default destination prefix is translated');
