#!/usr/bin/env node
// Hard-coded English UI copy, found before a user finds it.
//
// check-i18n guards the Chinese originals: every Chinese literal must be a
// dictionary key. It cannot see the other direction — an English literal typed
// straight into a component, like `{failure.retryable ? 'retryable' : 'not
// retryable'}` or `<div>cleanup: …</div>`. That text reaches every locale
// untranslated, and only a reader notices.
//
// This check walks the JSX of every component and reports English copy that is
// not inside t()/translate(): attribute text (title, aria-label, placeholder,
// alt, label, data-tip), rendered text between tags, and string literals
// rendered through an expression. Style objects, class names, ids, data
// attributes, URLs, paths, template placeholders and code identifiers are not
// UI copy and are skipped.
// The scanning rules live here so the self-test can exercise them in-process:
// a test that spawns `node` cannot tell "found nothing" from "never ran", and
// on CI that difference hid a broken gate.
import { parse } from '@babel/parser';

const TEXT_ATTRS = new Set(['title', 'aria-label', 'placeholder', 'alt', 'label', 'data-tip', 'aria-description']);
const SKIP_ATTRS = new Set(['className', 'style', 'id', 'type', 'role', 'key', 'name', 'value', 'href', 'src', 'htmlFor',
  'data-source', 'data-kind', 'data-tip-id', 'accept', 'autoComplete', 'list', 'form', 'target', 'rel', 'lang', 'dir']);

// Short words that are UI copy on their own. Anything else must read as prose
// (two or more words) to count, which keeps the check quiet on identifiers.
const VOCAB = new Set(['retryable', 'cleanup', 'loading', 'saving', 'cancel', 'delete', 'retry', 'close',
  'open', 'copy', 'paste', 'undo', 'redo', 'search', 'rename', 'export', 'import', 'download', 'upload',
  'error', 'warning', 'failed', 'success', 'empty', 'apply', 'reset', 'confirm', 'yes', 'no', 'ok', 'done',
  'queued', 'running', 'ready', 'pending', 'unknown', 'enabled', 'disabled', 'default', 'custom']);

// Values that are legitimately untranslated: brand names and format tokens.
const ALLOW = new Set(['OpenChatCut', 'Chat Cut', 'CapCut', 'CapCut 草稿库', 'JianYing', 'Claude Code',
  'ChatGPT', 'GitHub Copilot', 'Google AI', 'OpenAI', 'Anthropic', 'SHA-256', 'Premiere Pro', 'DaVinci Resolve',
  'Final Cut Pro', 'OPEN', 'WebM (VP8)', 'npm i -g @xai-official/grok && grok login']);

const CODEY = /^(?:[a-z]+[-_][a-z0-9-_]+|[a-z]+[A-Z][A-Za-z0-9]*|--?[a-z-]+|\d+(?:\.\d+)?(?:px|rem|em|%|s|ms)?|#[0-9a-f]{3,8}|https?:\/\/\S+|mailto:\S+|\/[\w./-]*|[\w.-]+\.(?:ts|tsx|js|mjs|json|css|md|png|svg|mp4|mp3|wav))$/;

/** A className list ("cc-tx-btn sm ghost") is not UI copy. */
const CLASS_LIST = /^[a-z][\w-]*(?:\s+[a-z][\w-]*)*$/;

/** CSS shorthand ("3px 8px", "4px 0 8px") and font stacks are not UI copy. */
const CSS_SHORTHAND = /^(?:-?[\d.]+(?:px|rem|em|%|s|ms|vh|vw)?\s*)+$/;
const CSS_VALUE = /(?:calc|var|rgba?|hsla?|linear-gradient|translate|rotate|scale|min|max|clamp)\(|\bsolid\b|\bdashed\b/;
const CSS_LIST = /^[\w\s,'"()-]+$/;

function looksLikeUiCopy(value, { allowSingleWord = true } = {}) {
  const text = value.trim();
  if (!text || text.length < 4) return false;
  if (ALLOW.has(text)) return false;
  if (!/[A-Za-z]{2}/.test(text)) return false;
  if (CODEY.test(text)) return false;
  // A className list is kebab-cased ("cc-tx-btn sm"); prose is not.
  const classLike = CLASS_LIST.test(text) && (text.includes('-') || text.split(/\s+/).every((word) => word.length <= 4));
  if (classLike && !VOCAB.has(text.toLowerCase())) return false;
  if (CSS_SHORTHAND.test(text)) return false;
  if (CSS_VALUE.test(text)) return false;
  if (text.includes(',') && CSS_LIST.test(text)) return false;
  if (/[{}<>]/.test(text)) return false;                                        // template placeholder / markup
  const words = text.split(/\s+/).filter((word) => /[A-Za-z]{2}/.test(word));
  if (words.length >= 2) return true;
  // A single word is only copy where it cannot be an identifier: rendered text
  // and text attributes. Inside an expression it is usually an enum value.
  return allowSingleWord && words.length === 1 && VOCAB.has(words[0].toLowerCase().replace(/[^a-z]/g, ''));
}

function isTranslateCall(node) {
  if (!node || node.type !== 'CallExpression') return false;
  const callee = node.callee;
  const name = callee?.type === 'Identifier' ? callee.name : callee?.type === 'MemberExpression' ? callee.property?.name : '';
  return ['t', 'translate', 'tData', 'localizedCatalogText', 'tr'].includes(name);
}

function walk(node, file, out, translated = false, attrName = null) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, file, out, translated, attrName);
    return;
  }
  const nextTranslated = translated || isTranslateCall(node);

  if (node.type === 'JSXText' && !translated) {
    const text = node.value.trim();
    if (looksLikeUiCopy(text)) out.push({ file, line: node.loc?.start.line ?? 0, value: text, where: 'text' });
  }

  if (node.type === 'JSXAttribute' && node.name?.name) {
    const name = node.name.name;
    const value = node.value;
    if (TEXT_ATTRS.has(name) && value?.type === 'StringLiteral') {
      if (!translated && looksLikeUiCopy(value.value)) {
        out.push({ file, line: value.loc?.start.line ?? 0, value: value.value, where: name });
      }
      return;   // a literal attribute value is reported once, here
    }
    if (SKIP_ATTRS.has(name)) return;   // style/class/id values are never UI copy
    if (value?.type === 'JSXExpressionContainer' && !translated) {
      // Same rules as rendered text: a comparison against a status is not copy.
      const literals = [];
      collectLiterals(value.expression, literals);
      for (const literal of literals) {
        if (looksLikeUiCopy(literal.value)) {
          out.push({ file, line: literal.loc?.start.line ?? 0, value: literal.value, where: name });
        }
      }
      return;
    }
    walk(value, file, out, translated, name);
    return;
  }

  if (node.type === 'StringLiteral' && !nextTranslated && attrName && TEXT_ATTRS.has(attrName)) {
    if (looksLikeUiCopy(node.value)) out.push({ file, line: node.loc?.start.line ?? 0, value: node.value, where: attrName });
  }

  // A literal rendered as a JSX child through an expression: {cond ? 'a' : 'b'}
  if (node.type === 'JSXExpressionContainer' && !translated) {
    const literals = [];
    collectLiterals(node.expression, literals);
    // A single word is only copy here when the expression is the copy itself:
    // a bare literal, or a ternary whose two branches are both literals. An
    // action id or an enum value ('undo', 'download') is not.
    const expression = node.expression;
    const bare = expression?.type === 'StringLiteral'
      || (expression?.type === 'ConditionalExpression'
        && expression.consequent?.type === 'StringLiteral'
        && expression.alternate?.type === 'StringLiteral');
    for (const literal of literals) {
      if (looksLikeUiCopy(literal.value, { allowSingleWord: bare })) {
        out.push({ file, line: literal.loc?.start.line ?? 0, value: literal.value, where: 'expression' });
      }
    }
  }

  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue;
    walk(node[key], file, out, nextTranslated, attrName);
  }
}

function collectLiterals(node, out) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { for (const child of node) collectLiterals(child, out); return; }
  if (node.type === 'StringLiteral') { out.push(node); return; }
  if (isTranslateCall(node)) return;
  // Values inside these are not rendered text: selectors and options in calls,
  // style objects, comparisons against a status, identifiers on members.
  const STOP = new Set(['CallExpression', 'ObjectExpression', 'BinaryExpression', 'MemberExpression',
    'ArrowFunctionExpression', 'FunctionExpression', 'TemplateLiteral', 'NewExpression', 'AssignmentExpression']);
  if (STOP.has(node.type)) return;
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue;
    collectLiterals(node[key], out);
  }
}

/** Violations in one file's source. Throws when the source cannot be parsed. */
export function scanSource(source, file) {
  const ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'jsx'], errorRecovery: false });
  const out = [];
  walk(ast.program, file, out);
  return out;
}
