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

console.log(`userTextDirection.verify: ${USER_TEXT_FIELDS.length} user-text fields follow their own script`);
