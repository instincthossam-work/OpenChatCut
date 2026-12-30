// Raw user-facing UI text must go through t(): check-i18n.mjs already guards
// Chinese literals in .tsx, but English/Arabic copy hardcoded in JSX text or
// in title/aria-label/placeholder/alt/label/description props slipped past it
// (a raw "Gap:" in the transcript view, a raw "Master" root-folder option,
// Arabic example placeholders in the Studio panel). This guard scans every
// .tsx under src/ with the same AST approach and fails on Latin/Arabic copy
// that is not a brand name, a technical unit/format label, or an example
// value. Chinese literals are dictionary keys translated at render time
// (t(label) inside the receiving component) and stay check-i18n's job.
// Desktop native dialogs must use localized() titles, never raw literals.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from '@babel/parser';
import { EN } from './dict/en';
import { AR } from './dict/ar';
import { IT } from './dict/it';
import { RU } from './dict/ru';

const ROOT = process.cwd();

// Brand names, technical units/formats, and example values that are the
// same in every UI language.
const ALLOWED_TEXT = new Set([
  'OpenChatCut', 'OPEN', 'Chat Cut', // product logo/brand
  'Aa', 'A+', 'A−', // caption font-size glyphs
  'LUT', 'PRO', 'CLI', 'SHA-256', // technical badges
  'fps', 'Mbps', 'px', 'px)', 's', // units
  'MP4 (H.264)', 'WebM (VP8)', // export formats
  '.env.local', 'npm i -g @xai-official/grok && grok login', // code/commands
]);
const ALLOWED_ATTR = new Set([
  'OpenChatCut', 'Codex', 'Cursor', 'Antigravity', // brand names (alt text)
  '@premiumai.store', '~/Movies/.../com.lveditor.draft', // example values
  '', '—', '#—', // empty / punctuation placeholders
]);
const TEXT_ATTRS = new Set(['title', 'aria-label', 'placeholder', 'alt', 'label', 'description', 'hint']);
const LATIN_OR_ARABIC = /[A-Za-z]{2,}|[؀-ۿ]{2,}/;

type Node = Record<string, unknown> & { type: string };

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

function* nodes(node: unknown): Generator<Node> {
  if (!node || typeof node !== 'object') return;
  const record = node as Record<string, unknown>;
  if (typeof record.type === 'string') yield record as Node;
  for (const [key, value] of Object.entries(record)) {
    if (['loc', 'range', 'start', 'end', 'extra', 'comments', 'leadingComments', 'trailingComments'].includes(key)) continue;
    if (Array.isArray(value)) for (const child of value) yield* nodes(child);
    else yield* nodes(value);
  }
}

function lineOf(node: Node): number {
  const loc = node.loc as { start: { line: number } } | undefined;
  return loc?.start.line ?? 0;
}

const offenders: string[] = [];
const tsxFiles = walk(path.join(ROOT, 'src')).filter((file) => {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  return rel.endsWith('.tsx') && !rel.endsWith('.verify.tsx') && !rel.startsWith('src/i18n/');
});
for (const file of tsxFiles) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  const ast = parse(fs.readFileSync(file, 'utf8'), {
    sourceType: 'module',
    sourceFilename: file,
    plugins: ['typescript', 'jsx'],
  });
  for (const node of nodes(ast.program)) {
    if (node.type === 'JSXText') {
      const text = String(node.value).trim().replace(/\s+/g, ' ');
      if (text && LATIN_OR_ARABIC.test(text) && !ALLOWED_TEXT.has(text)) {
        offenders.push(`${rel}:${lineOf(node)} raw JSX text ${JSON.stringify(text)} — route it through t()`);
      }
    }
    if (node.type === 'JSXAttribute') {
      const name = (node.name as Node | undefined)?.name;
      const value = node.value as Node | null;
      if (typeof name === 'string' && TEXT_ATTRS.has(name) && value?.type === 'StringLiteral') {
        const text = String(value.value);
        if (LATIN_OR_ARABIC.test(text) && !/[\u3400-\u9fff]/.test(text) && !ALLOWED_ATTR.has(text)) {
          offenders.push(`${rel}:${lineOf(node)} raw ${name}=${JSON.stringify(text)} — route it through t()`);
        }
      }
    }
    if (node.type === 'JSXExpressionContainer') {
      const expression = node.expression as Node | undefined;
      if (expression?.type === 'StringLiteral') {
        const text = String(expression.value);
        // Direct {'copy'} renders; CSS/keyframes strings are not copy.
        if (/[A-Za-z]{3,} [a-z]{2,}|[؀-ۿ]{3,} [؀-ۿ]{2,}/.test(text) && !text.includes('{')) {
          offenders.push(`${rel}:${lineOf(node)} raw JSX string ${JSON.stringify(text)} — route it through t()`);
        }
      }
    }
  }
}

// Desktop native dialogs/menus: titles and labels must be localized().
for (const file of walk(path.join(ROOT, 'desktop'))) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (!rel.endsWith('.ts') || /\.verify(-fixtures)?\.ts$/.test(rel)) continue;
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(/\b(title|label):\s*'([^']+)'/g)) {
    const text = match[2]!;
    // Brand title, and trilingual preflight labels (zh / en / ar in one
    // string, shown before any locale is known) are deliberate.
    if (text === 'OpenChatCut' || text.includes(' / ')) continue;
    offenders.push(`${rel}: raw desktop ${match[1]} ${JSON.stringify(text)} — use localized()`);
  }
}

assert.deepEqual(offenders, [], `raw UI text outside i18n:\n${offenders.join('\n')}`);

// The keys this sweep added exist in every shipped dictionary.
for (const key of ['主文件夹', '例如：不是会被封的账号，而是一项会一直陪着你的技能', '例如：关注我们并在 WhatsApp 上联系我们']) {
  assert.ok(key in EN, `missing EN translation: ${key}`);
  assert.ok(key in AR, `missing AR translation: ${key}`);
}
assert.ok('主文件夹' in IT, 'missing IT translation: 主文件夹');
assert.ok('主文件夹' in RU, 'missing RU translation: 主文件夹');
assert.equal(AR['主文件夹'], 'المجلد الرئيسي');
assert.equal(AR['例如：不是会被封的账号，而是一项会一直陪着你的技能'], 'مش حساب هيتقفل.. دي مهارة هتفضل معاك');

console.log(`raw UI text guard ok: ${tsxFiles.length} tsx files clean`);
