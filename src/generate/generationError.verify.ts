// Generation failures display localized: every key the mapper can emit
// exists in EN + AR, and every error template thrown by the server
// generation plugins / client submit helpers maps to Arabic at display
// time. Unknown Chinese collapses to the generic failure in ar/en but
// stays verbatim in zh; already-Arabic server messages pass through.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { displayGenerationError, GENERATION_ERROR_KEYS } from './generationError';
import { EN } from '../i18n/dict/en';
import { AR } from '../i18n/dict/ar';

const CJK = /[\u3400-\u9fff]/;
const ARABIC = /[\u0600-\u06ff]/;
for (const key of GENERATION_ERROR_KEYS) {
  assert.ok(key in EN, `generation error missing EN translation: ${key}`);
  assert.ok(key in AR, `generation error missing AR translation: ${key}`);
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

// Scan the generation sources for every thrown error template and require
// an Arabic display for a real-shaped instantiation of each.
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const pluginDir = join(root, 'server', 'plugins');
const GENERATION_FILE = /^(image|video|music|sound|voice|motion-video|fal-|grok-video-provider|minimax-video|ofox-video-provider|isolate-voice)/;
const files = [
  ...readdirSync(pluginDir)
    .filter((name) => GENERATION_FILE.test(name) && name.endsWith('.ts') && !name.includes('.verify.'))
    .map((name) => join(pluginDir, name)),
  ...readdirSync(here)
    .filter((name) => name.endsWith('.ts') && !name.includes('.verify.'))
    .map((name) => join(here, name)),
  join(root, 'src', 'media', 'useImageGeneration.ts'),
];
assert.ok(files.length > 40, `generation source scan found only ${files.length} files`);

const templates = new Set<string>();
for (const file of files) {
  const source = readFileSync(file, 'utf8');
  // throw new Error('...') / new Error(`...`) / reject(new Error(...)),
  // the `result.error ?? \`... failed (${status})\`` client fallbacks, and
  // the { error: 'method not allowed — use POST' } route replies.
  for (const match of source.matchAll(/(?:new Error\(\s*)(['"`])((?:\\.|(?!\1).)*?)\1/g)) {
    const body = match[2]!;
    if (!/[a-zA-Z]{3}/.test(body)) continue;
    templates.add(body);
  }
  for (const match of source.matchAll(/\?\?\s*(`(?:\\.|[^`])*?failed \((?:\\.|[^`])*?`)/g)) {
    templates.add(match[1]!.slice(1, -1));
  }
  for (const match of source.matchAll(/error:\s*'(method not allowed[^']*)'/g)) {
    templates.add(match[1]!);
  }
}
// Nested-template throw the literal scan truncates; sample it directly.
templates.add('failed to materialize generation timeline slice: ${stderr}');

let checked = 0;
for (const template of templates) {
  const sample = template.replace(/\$\{[^}]*\}/g, 'X');
  // Provider/status interpolations can be numeric or detail text; the
  // Arabic wrapper must appear either way.
  const shown = displayGenerationError(sample, tAr);
  assert.ok(
    ARABIC.test(shown),
    `generation error not localized to Arabic: ${JSON.stringify(sample)} -> ${JSON.stringify(shown)}`,
  );
  checked += 1;
}
assert.ok(checked > 400, `generation template scan checked only ${checked} templates`);

// Spot-check exact shapes, zh passthrough and already-localized text.
assert.equal(
  displayGenerationError('Fal is not configured. Set FAL_KEY in .env.local and restart.', tAr),
  'Fal غير مُهيّأ. ضع FAL_KEY في .env.local وأعد التشغيل.',
);
assert.equal(
  displayGenerationError('captionAlign must be one of center, left', tAr),
  'captionAlign يجب أن يكون واحدًا من center, left',
);
assert.equal(
  displayGenerationError('image generation failed (500)', tAr),
  'فشل توليد image (500)',
);
assert.equal(displayGenerationError('生成失败：未知原因', tAr), 'فشل التوليد، حاول مرة أخرى');
assert.equal(displayGenerationError('生成失败：未知原因', tEn), 'Generation failed, please retry');
assert.equal(displayGenerationError('生成失败：未知原因', tZh), '生成失败：未知原因');
assert.equal(
  displayGenerationError('المزوّد غير مُهيّأ', tAr),
  'المزوّد غير مُهيّأ',
);

console.log(`generationError.verify: ${GENERATION_ERROR_KEYS.length} keys in EN+AR, ${checked} source templates localize to Arabic`);
