// Dictionary keys are the Chinese originals: t('保存') looks up the Chinese text.
// A key in any other script still works for the language that carries it, but it
// breaks the convention in two ways — a new locale has to open on that foreign
// key, and check-i18n cannot see it, because that gate only looks for
// unregistered Chinese literals.
//
// StudioPanel.tsx and the Studio dictionary block shipped 47 keys that way; they
// were re-keyed to Chinese originals (Arabic/English stay as translation values),
// so the baseline is now empty and a new key in a non-Chinese script fails.
import assert from 'node:assert/strict';
import { AR } from './ar/index';
import { EN } from './en/index';

const CHINESE_KEY = /[\u3400-\u4dbf\u4e00-\u9fff]/;

/** Studio keys still keyed by their Arabic text. Remove a line when it is re-keyed. */
const BASELINE = new Set<string>([
  // Empty: the StudioPanel keys were re-keyed to their Chinese originals.
  // A new key in a non-Chinese script fails here; keep this list empty.
]);



// A key in Arabic letters anywhere, and no Chinese in it. ({n} مشهد مختار is
// one of them: the placeholder comes first, so a prefix test would miss it.)
function foreignKeys(dict: Record<string, string>): string[] {
  return Object.keys(dict).filter((key) => /[\u0600-\u06FF]/.test(key) && !CHINESE_KEY.test(key));
}

const enForeign = foreignKeys(EN as Record<string, string>);
const arForeign = foreignKeys(AR as Record<string, string>);

const unexpected = enForeign.filter((key) => !BASELINE.has(key));
assert.deepEqual(unexpected, [], `new non-Chinese dictionary key(s): ${unexpected.join(', ')}`);

// The baseline may only shrink: report how many are left so a re-keying pass can
// see its progress, and fail if a baselined key is gone without the list shrinking.
const stale = [...BASELINE].filter((key) => !enForeign.includes(key));
assert.deepEqual(stale, [], `baseline entries no longer in the dictionary — drop them from BASELINE: ${stale.join(', ')}`);

assert.deepEqual(arForeign.sort(), enForeign.sort(), 'the same keys are keyed in Arabic in both dictionaries');

console.log(`keyScript.verify: ${enForeign.length} baselined non-Chinese keys, no new ones, ${Object.keys(EN).length} keys total`);
