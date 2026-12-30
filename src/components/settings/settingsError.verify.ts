// Settings/accounts failures display localized: every key the mapper can
// emit exists in EN + AR, and every error template thrown by the server
// settings/account plugins and the client settings panes maps to Arabic at
// display time. Unknown Chinese collapses to the generic failure in ar/en
// but stays verbatim in zh; already-Arabic server messages pass through.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { displaySettingsError, SETTINGS_ERROR_KEYS } from './settingsError';
import { EN } from '../../i18n/dict/en';
import { AR } from '../../i18n/dict/ar';

const CJK = /[\u3400-\u9fff]/;
const ARABIC = /[\u0600-\u06ff]/;
for (const key of SETTINGS_ERROR_KEYS) {
  assert.ok(key in EN, `settings error missing EN translation: ${key}`);
  assert.ok(key in AR, `settings error missing AR translation: ${key}`);
  assert.ok(!CJK.test(EN[key]!), `EN not clean for: ${key}`);
  assert.ok(!CJK.test(AR[key]!), `AR not clean for: ${key}`);
  assert.ok(ARABIC.test(AR[key]!), `AR has no Arabic for: ${key}`);
}

const makeT = (dict: Record<string, string>) =>
  (key: string, params?: Record<string, string | number>) =>
    (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`));
const tAr = makeT(AR);
const tEn = makeT(EN);
const tZh = makeT({});

// Scan the settings sources for every thrown/replied error template and
// require an Arabic display for a real-shaped instantiation of each.
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const ACCOUNT_PLUGINS = [
  'server/plugins/antigravity-agent.ts',
  'server/plugins/copilot-agent.ts',
  'server/plugins/claude-code-agent.ts',
  'server/plugins/codex-agent.ts',
];
const files = [
  'server/plugins/settings.ts',
  'server/plugins/xai-oauth.ts',
  'server/plugins/asr-models.ts',
  'server/plugins/model-packs.ts',
  'server/plugins/model-pack-install.ts',
  'server/keystore.ts',
  'server/xai-oauth-session.ts',
  'server/data-dir.ts',
  'server/media-dir.ts',
  'server/plugins/hf-proxy.ts',
  'server/plugins/hf-download-transport.ts',
  'server/plugins/upload-post-client.ts',
  'server/plugins/voice.ts',
  'server/plugins/voice-edge-provider.ts',
  'server/plugins/voice-validation.ts',
  ...ACCOUNT_PLUGINS,
  'server/antigravity/client.ts',
  'server/copilot/client.ts',
  'shared/model-capabilities.ts',
  'shared/model-packs/client.ts',
  'src/components/settings/SettingsDialog.tsx',
  'src/components/settings/settingsVendorPane.tsx',
  'src/components/settings/EdgeTtsVendorPane.tsx',
  'src/components/settings/LocalAsrPane.tsx',
  'src/components/settings/LocalModelPackPane.tsx',
  'src/components/settings/SemanticModelPackPane.tsx',
  'src/components/settings/XaiOauthVendorPane.tsx',
  'src/components/settings/ModelCapabilityEditor.tsx',
  'src/components/settings/local-asr-model-mutation.ts',
  'src/components/settings/ClaudeCodeAccountCard.tsx',
  'src/components/settings/CodexAccountCard.tsx',
];

const templates = new Set<string>();
const add = (body: string) => {
  if (!/[a-zA-Z]{3}/.test(body)) return;
  // Concatenation fragments ('...: ' + '...') are sampled whole below.
  if (body.endsWith(' ')) return;
  templates.add(body.replace(/\\`/g, '`'));
};
for (const file of files) {
  const source = readFileSync(join(root, file), 'utf8');
  // throw new Error('...') / new DOMException(`...`) / reject(new Error(...))
  for (const match of source.matchAll(/new (?:Error|DOMException)\(\s*(['"`])((?:\\.|(?!\1).)*?)\1/g)) {
    add(match[2]!);
  }
  // new HttpError(400, '...') / EdgeTtsError('code', `...`) /
  // UploadPostError(412, 'code', '...') / CopilotProcessError(`...`) /
  // AntigravityProcessError(`...`)
  for (const match of source.matchAll(
    /new (?:HttpError|EdgeTtsError)\(\s*(?:\d+|'[^']*')\s*,\s*(['"`])((?:\\.|(?!\1).)*?)\1/g,
  )) {
    add(match[2]!);
  }
  for (const match of source.matchAll(
    /new UploadPostError\(\s*\d+\s*,\s*'[^']*'\s*,\s*(['"`])((?:\\.|(?!\1).)*?)\1/g,
  )) {
    add(match[2]!);
  }
  for (const match of source.matchAll(
    /new (?:CopilotProcessError|AntigravityProcessError)\(\s*(['"`])((?:\\.|(?!\1).)*?)\1/g,
  )) {
    add(match[2]!);
  }
  // { error: '...' } route replies and status/model error literals.
  for (const match of source.matchAll(/error:\s*(['"`])((?:\\.|(?!\1).)*?)\1/g)) {
    add(match[2]!);
  }
  // unsupportedMessage()/unavailableMessage() returns in account plugins.
  if (ACCOUNT_PLUGINS.includes(file)) {
    for (const match of source.matchAll(/return (['"`])((?:\\.|(?!\1).)*?)\1;/g)) {
      if (match[2]!.includes(' ')) add(match[2]!);
    }
  }
}
// Concatenated / default-parameter / provider templates the literal scan
// cannot assemble; sample them directly.
templates.add('the SQLite project store cannot be relocated while it is open: '
  + 'moving a live database needs a quiesced snapshot, which this setting does not do');
templates.add('Copilot CLI not found. Install it (`brew install copilot` or `npm i -g @github/copilot`) '
  + 'or set OPENCHATCUT_COPILOT_PATH.');
templates.add('Unable to install ${installedRoot} or restore its previous directory');
templates.add('Upload-Post request failed (${response.status})');
templates.add('Copilot CLI is unavailable.');
templates.add('Codex app-server is unavailable.');
templates.add('Failed to fetch');

let checked = 0;
for (const template of templates) {
  const sample = template.replace(/\$\{[^}]*\}/g, 'X');
  const shown = displaySettingsError(sample, tAr);
  assert.ok(
    ARABIC.test(shown),
    `settings error not localized to Arabic: ${JSON.stringify(sample)} -> ${JSON.stringify(shown)}`,
  );
  checked += 1;
}
assert.ok(checked > 120, `settings template scan checked only ${checked} templates`);

// Spot-check exact shapes, zh passthrough and already-localized text.
assert.equal(
  displaySettingsError('Failed to fetch', tAr),
  'تعذّر الوصول إلى الخدمة المحلية. تأكد أن خدمة OpenChatCut تعمل ثم حاول مرة أخرى.',
);
assert.equal(displaySettingsError('Failed to fetch', tEn), 'Failed to fetch');
assert.equal(
  displaySettingsError('invalid storage directory', tAr),
  'مجلد التخزين غير صالح',
);
assert.equal(
  displaySettingsError('storage directory is pinned by OPENCHATCUT_DATA_DIR and cannot be changed from settings', tAr),
  'مجلد التخزين مثبّت بواسطة OPENCHATCUT_DATA_DIR ولا يمكن تغييره من الإعدادات',
);
assert.equal(displaySettingsError('HTTP 500', tAr), 'فشل الطلب (HTTP 500)');
assert.equal(
  displaySettingsError('Not signed in. Run `copilot login` in a terminal.', tAr),
  'غير مسجّل الدخول. شغّل `copilot login` في الطرفية.',
);
assert.equal(displaySettingsError('设置失败：未知原因', tAr), 'فشل إجراء الإعدادات، حاول مرة أخرى');
assert.equal(displaySettingsError('设置失败：未知原因', tEn), 'Settings operation failed, please retry');
assert.equal(displaySettingsError('设置失败：未知原因', tZh), '设置失败：未知原因');
assert.equal(
  displaySettingsError('المجلد غير قابل للكتابة', tAr),
  'المجلد غير قابل للكتابة',
);
// Already-localized controller errors (hooks ran them through t()) pass
// through in every locale, including the Chinese zh original.
assert.equal(
  displaySettingsError('无法连接 Codex 服务，请确认开发服务正在运行。', tZh),
  '无法连接 Codex 服务，请确认开发服务正在运行。',
);

console.log(`settingsError.verify: ${SETTINGS_ERROR_KEYS.length} keys in EN+AR, ${checked} source templates localize to Arabic`);
