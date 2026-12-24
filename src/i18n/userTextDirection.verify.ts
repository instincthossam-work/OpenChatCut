// Direction of text and inline edges across components: user text follows its
// own script, machine text stays LTR, and one-sided edges use logical sides.
// (The timeline is exempt — it is a machine surface that stays LTR by design.)
//
// Text the user types is user text, not UI text. A caption, a chat message, a
// review comment or a marker note written in Arabic has to read right-to-left
// even when the interface is English, and the reverse. dir="auto" on the input
// makes each field follow the first strong character of its own content.
//
// Code/config fields (markdown frontmatter, JSON, prompts for the model's
// system role) are deliberately NOT in this list: they are machine text and
// belong LTR.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const USER_TEXT_FIELDS = [
  '../captions/CaptionCueEditor.tsx',
  '../captions/CaptionPreviewEditor.tsx',
  '../captions/ManualCaptionEditor.tsx',
  '../components/StudioPanel.tsx',
  '../components/chat/ChatComposer.tsx',
  '../components/chat/WidgetCard.tsx',
  '../components/inspector/CaptionInspectorControls.tsx',
  '../components/inspector/InspectorMediaControls.tsx',
  '../components/inspector/PropSchemaField.tsx',
  '../components/preview/PreviewTextEditBar.tsx',
  '../components/settings/DesignStylePanelSections.tsx',
  '../components/timeline/MarkerEditor.tsx',
  '../library/SkillsTabPanel.tsx',
  '../media/GenerateImageDialog.tsx',
  '../review/ReviewCommentsButton.tsx',
  '../script-to-video/ScriptToVideoDialog.tsx',
];

for (const rel of USER_TEXT_FIELDS) {
  const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
  const opens = [...src.matchAll(/<textarea\b[^>]*>/g)].map((m) => m[0]);
  if (!opens.length) continue;
  const missing = opens.filter((tag) => !/\bdir=/.test(tag));
  assert.equal(
    missing.length,
    0,
    `${rel}: ${missing.length} textarea(s) without dir="auto" (user text must follow its own script)`,
  );
}


// The other half of the same rule: machine text keeps LTR. The shared settings
// inputs render API keys, base URLs, model ids and absolute paths — in the
// Arabic UI those segments would reorder and read as a different value.
const vendorPane = readFileSync(new URL('../components/settings/settingsVendorPane.tsx', import.meta.url), 'utf8');
const textInput = vendorPane.slice(vendorPane.indexOf('function TextInput'), vendorPane.indexOf('function DirectoryInput'));
assert.ok(/<input[\s\S]{0,120}?dir="ltr"/.test(textInput), 'settings text input (keys/URLs/model ids) is LTR');
const dirInput = vendorPane.slice(vendorPane.indexOf('function DirectoryInput'));
assert.ok(/<input dir="ltr"/.test(dirInput), 'settings directory input (absolute path) is LTR');


// Rendered user text needs the same treatment as the field it was typed in:
// a comment or chat message written in Arabic must read RTL in any UI language.
const reviewPane = readFileSync(new URL('../review/ReviewCommentsButton.tsx', import.meta.url), 'utf8');
assert.ok(/<p dir="auto"[^>]*>\{comment\.text\}/.test(reviewPane), 'review comment text carries dir="auto"');
assert.ok(/<div key=\{entry\.id\} dir="auto"/.test(reviewPane), 'review replies carry dir="auto"');
const chatMessage = readFileSync(new URL('../components/chat/ChatMessage.tsx', import.meta.url), 'utf8');
assert.ok(/<div dir="auto" style=\{\{ maxWidth: '86%'/.test(chatMessage), 'chat message bubble carries dir="auto"');


// Saved names are user text too: a version the user renamed and an exported
// file named in Arabic.
for (const [rel, pattern, label] of [
  ['../components/VersionHistory.tsx', /<div dir="auto"[^>]*>\{v\.name\}/, 'version name'],
  ['../components/ExportHistory.tsx', /<div dir="auto"[^>]*>\{r\.name\}/, 'export history name'],
] as const) {
  const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
  assert.ok(pattern.test(src), `${label} carries dir="auto"`);
}


// Approval values are the highest-stakes machine text in the app: the user
// approves an action by reading the command or path. They must not reorder.
const approval = readFileSync(new URL('../components/chat/ApprovalDetails.tsx', import.meta.url), 'utf8');
assert.ok(/<code dir="ltr"/.test(approval), 'approval detail values are LTR');
assert.ok(/<span dir="ltr">\{operationId\}/.test(approval), 'operation id is LTR');
assert.ok(/<span dir="ltr">\{argsDigest\}/.test(approval), 'args digest is LTR');


// marginLeft: 'auto' pushes a flex item to the trailing edge only in LTR. In
// the Arabic UI it pinned items to the right while the layout ran the other
// way. marginInlineStart: 'auto' is the same push in both directions.
import { execFileSync } from 'node:child_process';
const offenders = (() => {
  try {
    return execFileSync('rg', ['-n', "margin(Left|Right): 'auto'", 'src', '-g', '*.tsx'], { encoding: 'utf8' });
  } catch (error) {
    const out = (error as { stdout?: string }).stdout ?? '';
    return out;
  }
})().trim();
assert.equal(offenders, '', `physical auto margins left in components:\n${offenders}`);


// A one-sided border separates two panels along an inline edge. Physical
// borderLeft/borderRight put the separator on the outer edge in the Arabic UI.
// The timeline is exempt: it is a machine surface that stays LTR by design.
const physicalBorders = (() => {
  try {
    return execFileSync('rg', ['-n', 'border(Left|Right)', 'src', '-g', '*.tsx'], { encoding: 'utf8' });
  } catch (error) {
    return (error as { stdout?: string }).stdout ?? '';
  }
})()
  .split('\n')
  .filter((line) => line && !line.startsWith('src/components/timeline/'))
  .filter((line) => !line.includes('.verify.'));
assert.equal(physicalBorders.join('\n'), '', `physical borders left outside the timeline:\n${physicalBorders.join('\n')}`);


// Padding that makes room for a control on one side is an inline edge too.
// PreviewPanel reads computed paddingLeft/Right for layout math — that is a
// measurement, not a declaration, so it stays.
const physicalPadding = (() => {
  try {
    return execFileSync('rg', ['-n', 'padding(Left|Right):', 'src', '-g', '*.tsx'], { encoding: 'utf8' });
  } catch (error) {
    return (error as { stdout?: string }).stdout ?? '';
  }
})()
  .split('\n')
  .filter((line) => line && !line.includes('.verify.'))
  .filter((line) => !line.startsWith('src/components/timeline/'))
  .filter((line) => !line.startsWith('src/components/PreviewPanel.tsx'));
assert.equal(physicalPadding.join('\n'), '', `physical padding left in components:\n${physicalPadding.join('\n')}`);


// The timeline stays LTR as a machine surface, but the user's own words inside
// it (a clip name, a custom track name) still follow their own script.
const lane = readFileSync(new URL('../components/timeline/TrackLane.tsx', import.meta.url), 'utf8');
assert.ok(/<span dir="auto" className=\{`cc-clip-label/.test(lane), 'clip label follows its own script');
const trackHead = readFileSync(new URL('../components/timeline/TrackHead.tsx', import.meta.url), 'utf8');
assert.ok(/<span dir="auto" className="cc-track-name-custom"/.test(trackHead), 'custom track name follows its own script');


// Alignment of a menu row or list item is an inline edge as well.
const physicalAlign = (() => {
  try {
    return execFileSync('rg', ['-n', "textAlign: '(left|right)'", 'src', '-g', '*.tsx'], { encoding: 'utf8' });
  } catch (error) {
    return (error as { stdout?: string }).stdout ?? '';
  }
})().split('\n').filter((line) => line && !line.includes('.verify.'));
assert.equal(physicalAlign.join('\n'), '', `physical text-align left in components:\n${physicalAlign.join('\n')}`);


// The export destination is a filesystem path shown next to the export button.
const destinationBar = readFileSync(new URL('../export/ExportDestinationBar.tsx', import.meta.url), 'utf8');
assert.ok(/<strong dir=\{downloads \? undefined : 'ltr'\}/.test(destinationBar), 'export destination path is LTR');


// A model id is an identifier, not prose: claude-sonnet-4-5 must read as one token.
const picker = readFileSync(new URL('../components/chat/ComposerModelPicker.tsx', import.meta.url), 'utf8');
assert.ok(/<small dir="ltr"[^>]*>\{choice\.model\}/.test(picker), 'model id in the picker is LTR');
const toolbar = readFileSync(new URL('../components/chat/ComposerToolbar.tsx', import.meta.url), 'utf8');
assert.ok(/<span dir="ltr"[^>]*>\{activeModel\?\.model/.test(toolbar), 'active model id is LTR');


// A transcript paragraph is what was said: Arabic speech reads right-to-left
// in any interface language, while its timecode stays a machine token.
const transcript = readFileSync(new URL('../media/TranscriptViewerDialog.tsx', import.meta.url), 'utf8');
assert.ok(/<p[^>]*dir="auto"[^>]*className="cc-transcript-viewer-paragraph"/.test(transcript), 'transcript paragraph follows its own script');
assert.ok(/<span dir="ltr" className="cc-transcript-viewer-time"/.test(transcript), 'transcript timecode is LTR');


// A <code> element is machine text by construction: operation ids, digests,
// tool names, slugs, .env.local, the mobile upload URL. Each one reordered in
// the Arabic UI. Mixed-content lines wrap only the value instead.
const bareCode = (() => {
  try {
    return execFileSync('rg', ['-n', '<code', 'src', '-g', '*.tsx'], { encoding: 'utf8' });
  } catch (error) {
    return (error as { stdout?: string }).stdout ?? '';
  }
})()
  .split('\n')
  .filter((line) => line && !line.includes('.verify.') && !line.includes('dir='));
assert.equal(bareCode.join('\n'), '', `code elements without a direction:\n${bareCode.join('\n')}`);


// An email address is machine text: in the Arabic UI the @ and the dots can
// reorder around it.
const headerLinks = readFileSync(new URL('../components/DashboardHeaderLinks.tsx', import.meta.url), 'utf8');
assert.ok(/<a dir="ltr" href=\{`mailto:/.test(headerLinks), 'author email link is LTR');


// In the export dialog the draft name is the user's words and the draft path is
// a filesystem location: one follows its script, the other stays LTR.
const exportTabs = readFileSync(new URL('../export/ExportDialogTabs.tsx', import.meta.url), 'utf8');
assert.ok(/className="cc-export-select" dir="auto" value=\{draftName\}/.test(exportTabs), 'draft name follows its own script');
assert.ok(/className="cc-export-select" dir="ltr" placeholder="~\/Movies/.test(exportTabs), 'draft path is LTR');


// Assistant markdown: a fenced code block must stay LTR inside the Arabic UI.
const markdown = readFileSync(new URL('../components/chat/Markdown.tsx', import.meta.url), 'utf8');
assert.ok(/pre: \(\{ children \}\) => <pre dir="ltr">/.test(markdown), 'markdown code blocks are LTR');

console.log(`userTextDirection.verify: ${USER_TEXT_FIELDS.length} user-text fields follow their own script`);
