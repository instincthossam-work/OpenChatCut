// The library dock's text fields are the first thing an Arabic user types into.
// A search box must follow what is being typed (a Latin query in the Arabic
// interface, an Arabic query in the English one), and a URL field must stay
// left to right whatever the interface language is. The search icons sit on the
// leading edge, so their insets are logical.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = (name: string) => readFileSync(fileURLToPath(new URL(name, import.meta.url)), 'utf8');

const extensionDiscover = source('./ExtensionDiscover.tsx');
assert.match(extensionDiscover, /dir="auto"[\s\S]{0,120}placeholder=\{t\('搜索扩展…'\)\}/, 'the extension search follows its own text');
assert.match(extensionDiscover, /insetInlineStart: 8/, 'the extension search icon sits on the leading edge');
assert.match(extensionDiscover, /paddingInline: '25px 8px'/, 'the extension search reserves its leading padding logically');

const skills = source('./SkillsTabPanel.tsx');
assert.match(skills, /type="search"[\s\S]{0,160}dir="auto"/, 'the skill search follows its own text');
assert.match(skills, /paddingInline: '26px 9px'/, 'the skill search reserves its leading padding logically');
assert.match(skills, /value=\{name\}\s*\n\s*dir="auto"/, 'a skill name follows its own text');

const sounds = source('./SoundBrowser.tsx');
assert.match(sounds, /id="cc-sound-library-search"[\s\S]{0,120}dir="auto"/, 'the sound search follows its own text');

const extensionParts = source('./ExtensionCenterParts.tsx');
assert.match(extensionParts, /value=\{url\}\s*\n\s*dir="ltr"/, 'an extension URL stays left to right');

console.log('libraryTextFields.verify: the library dock fields follow their own text, URLs stay LTR');
