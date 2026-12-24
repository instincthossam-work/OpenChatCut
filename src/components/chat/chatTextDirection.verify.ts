// A chat message is the one place where the language of the content and the
// language of the interface are often different: an Arabic user writes Arabic
// in an Arabic interface, but asks for English text and reads an English reply,
// and a code block is Latin whatever the reply says. These are source contracts
// because the real check is how the browser lays the text out.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

const message = source('./ChatMessage.tsx');
assert.match(
  message,
  /<div dir="auto" style=\{\{ maxWidth: '86%'/,
  'the user bubble follows the language of what was written',
);

const markdown = source('./Markdown.tsx');
assert.match(markdown, /<div className="cc-md" dir="auto"/, 'a reply follows the language it is written in');
assert.match(markdown, /<pre dir="ltr" style=\{\{ unicodeBidi: 'isolate'/, 'a code block stays left to right inside an Arabic reply');
assert.match(markdown, /<code className=\{className\} dir="ltr">/, 'a fenced block stays left to right');
assert.match(markdown, /<code dir="ltr" style=\{\{ unicodeBidi: 'isolate' \}\}>/, 'inline code stays left to right');
assert.doesNotMatch(markdown, /className="cc-md" dir="(ltr|rtl)"/, 'the reply is never pinned to one direction');

console.log('chatTextDirection.verify: bubbles and code blocks each keep their own direction');
