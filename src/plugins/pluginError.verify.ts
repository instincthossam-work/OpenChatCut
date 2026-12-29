// Plugin install errors display localized: every key the mapper can emit
// exists in EN + AR, real validator/install messages map to Arabic without
// leftover Chinese templates, and unknown text passes through.
import assert from 'node:assert/strict';
import { displayPluginError, PLUGIN_ERROR_KEYS } from './pluginError';
import { validatePack } from './validate';
import { EN } from '../i18n/dict/en';
import { AR } from '../i18n/dict/ar';

const CJK = /[\u3400-\u9fff]/;
for (const key of PLUGIN_ERROR_KEYS) {
  assert.ok(key in EN, `plugin error missing EN translation: ${key}`);
  assert.ok(key in AR, `plugin error missing AR translation: ${key}`);
  assert.ok(!CJK.test(EN[key]!), `EN not clean for: ${key}`);
  assert.ok(!CJK.test(AR[key]!), `AR not clean for: ${key}`);
}

const tAr = (key: string, params?: Record<string, string | number>) =>
  (AR[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`));

// A pack that trips several validator branches at once.
const bad = validatePack({
  format: 'nope',
  id: 'Bad ID!',
  name: '',
  version: '1',
  items: [
    { id: 'x', name: 'أ', type: 'mystery' },
    { id: 'x', name: 'ب', type: 'fx', frag: '', props: [{ key: 'a b' }] },
    'not-an-object',
  ],
});
assert.equal(bad.ok, false);
if (!bad.ok) {
  assert.ok(bad.errors.length >= 6, `expected several errors, got ${bad.errors.length}`);
  for (const error of bad.errors) {
    const shown = displayPluginError(error, tAr);
    assert.ok(!CJK.test(shown), `Arabic display still has Chinese: ${error} -> ${shown}`);
  }
}

assert.equal(
  displayPluginError('下载失败:HTTP 404', tAr),
  'فشل التنزيل: HTTP 404',
);
assert.equal(
  displayPluginError('「توهج」shader 编译失败:boom', tAr),
  'فشل تجميع shader «توهج»: boom',
);
assert.equal(displayPluginError('user text', tAr), 'user text');

console.log(`pluginError.verify ok: ${PLUGIN_ERROR_KEYS.length} error keys translated EN+AR`);
