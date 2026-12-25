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

// The composer is where an Arabic user types: the field follows what is being
// written, so an Arabic message is not typed into a left-aligned box in an
// English interface (or the reverse).
const composer = source('./ChatComposer.tsx');
assert.match(composer, /data-cc-chat-composer\s*\n\s*dir="auto"/, 'the composer follows the language being typed');

// A proposal is model-written text: its title, summary, impact and each
// operation follow their own direction too.
const proposal = source('./ProposalCard.tsx');
assert.match(proposal, /className="cc-proposal-title" dir="auto"/, 'the proposal title follows its text');
assert.match(proposal, /className="cc-proposal-summary" dir="auto"/, 'the summary follows its text');
assert.match(proposal, /className="cc-proposal-impact" dir="auto"/, 'the impact follows its text');
assert.match(proposal, /className="cc-proposal-op-body" dir="auto"/, 'each operation follows its text');

// A run's metrics are numbers, percentages and elapsed times, and the run timer
// is a value too: each keeps its own order inside the Arabic interface.
const inspector = source('./AgentRunInspector.tsx');
assert.match(inspector, /<span style=\{metric\}[^>]*><span style=\{\{ color: theme\.textDim \}\}>\{label\}<\/span> <span dir="ltr">\{value \?\? '—'\}<\/span><\/span>/, 'every run metric keeps its order');
const status = source('./ChatRunStatus.tsx');
assert.match(status, /<span dir="ltr" style=\{\{ fontVariantNumeric: 'tabular-nums', opacity: 0\.75, flexShrink: 0 \}\}>\{seconds\.toFixed\(1\)\}s<\/span>/, 'the elapsed run timer keeps its s on the right');

console.log('chatTextDirection.verify: bubbles, composer, proposals and code blocks each keep their own direction');
