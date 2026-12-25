// The account panes print machine values inside an Arabic shell: an email, a
// plan name, a CLI version, a device code, a login command. Two different
// treatments are needed, and mixing them up is the bug this file guards.
//
// An element whose whole content is the value (a version tag, a code block, an
// email) takes dir="ltr": the value owns its box, so its base direction is its
// own. A value spliced into a translated sentence takes isolateLtr: the Arabic
// keeps its direction and the value keeps its order inside it.
//
// Raw runtime errors are neither: they arrive in whatever language the CLI
// printed, so they take dir="auto" and follow their own first strong character.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isolateLtr } from '../../i18n/bidi';

const read = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8');

// isolateLtr marks a left-to-right token without adding width.
assert.equal(isolateLtr('claude-sonnet-4-5'), '\u2066claude-sonnet-4-5\u2069');
assert.equal(isolateLtr(''), '');

const codex = read('CodexAccountCard.tsx');
assert.match(codex, /<span dir="ltr" title=\{account\.email\}>\{account\.email\}<\/span>/, 'the Codex email keeps its order');
assert.match(codex, /plan: isolateLtr\(account\.planType\)/, 'the Codex plan is isolated inside the Arabic label');
assert.match(codex, /<span dir="ltr" style=\{versionTag\}>\{t\('Codex CLI \{version\}'/, 'the Codex version tag reads left to right');
assert.match(codex, /<code dir="ltr" tabIndex=\{0\}/, 'a Codex device code and login address read left to right');
assert.match(codex, /role="alert" dir="auto" style=\{errorText\}>\{controller\.error/, 'a Codex runtime error follows its own language');

const claude = read('ClaudeCodeAccountCard.tsx');
assert.match(claude, /<span dir="ltr" title=\{account\.email\}>\{account\.email\}<\/span>/, 'the Claude email keeps its order');
assert.match(claude, /plan: isolateLtr\(account\.subscriptionType\)/, 'the Claude plan is isolated inside the Arabic label');
assert.match(claude, /<span dir="ltr" style=\{versionTag\}>\{t\('Claude Code CLI \{version\}'/, 'the Claude version tag reads left to right');
assert.match(claude, /<code dir="ltr" tabIndex=\{0\}/, 'the claude auth commands read left to right');

const copilot = read('CopilotAccountCard.tsx');
assert.match(copilot, /t\('账号'\)\}: \{isolateLtr\(status\.account\.login\)\}/, 'the Copilot login is isolated inside the Arabic label');
assert.match(copilot, /t\('登录方式'\)\}: \{isolateLtr\(status\.account\.authType\)\}/, 'the Copilot sign-in method is isolated');
assert.match(copilot, /t\('主机'\)\}: \{isolateLtr\(status\.account\.host\)\}/, 'the Copilot host is isolated');
assert.match(copilot, /<span dir="ltr" style=\{versionTag\}>v\{status\.version\}<\/span>/, 'the Copilot version tag reads left to right');

const antigravity = read('AntigravityAccountCard.tsx');
assert.match(antigravity, /t\('账号'\)\}: \{isolateLtr\(status\.account\.email\)\}/, 'the Antigravity email is isolated');
assert.match(antigravity, /t\('套餐'\)\}: \{isolateLtr\(status\.account\.planType\)\}/, 'the Antigravity plan is isolated');
assert.match(antigravity, /<span dir="ltr" style=\{versionTag\}>v\{status\.version\}<\/span>/, 'the Antigravity version tag reads left to right');

const hub = read('AccountsHubPane.tsx');
assert.match(hub, /<span dir="ltr">\{summary\.email\}<\/span>/, 'the hub email keeps its order');
assert.match(hub, /plan: isolateLtr\(summary\.plan\)/, 'the hub plan is isolated');
assert.match(hub, /<span dir="ltr">CLI \{summary\.version\}<\/span>/, 'the hub version keeps its order: a space between two Latin runs is not a place to reorder');
assert.match(hub, /<code dir="ltr" style=\{code\}>\{def\.loginCommand\}<\/code>/, 'the hub login command reads left to right');
assert.match(hub, /role="alert" dir="auto" style=\{\{ \.\.\.note, color: WARN \}\}/, 'a hub error follows its own language');

const xai = read('XaiOauthVendorPane.tsx');
assert.match(xai, /<span dir="ltr">\{status\.email\}<\/span>/, 'the Grok email keeps its order');
assert.match(xai, /<span dir="ltr" style=\{code\}>npm i -g @xai-official\/grok && grok login<\/span>/, 'the Grok install command reads left to right');
assert.match(xai, /<span dir="auto" style=\{\{ color: '#f77' \}\}>\{status\.error\}<\/span>/, 'a Grok status error follows its own language');
assert.match(xai, /<span dir="auto" style=\{\{ color: '#f77' \}\}>\{actionError\}<\/span>/, 'a Grok action error follows its own language');

// The expiry line stays as the locale formats it: formatUiDate already lays a
// date out for the reading order of its own locale, so isolating it again would
// fight the formatter.
assert.doesNotMatch(xai, /isolateLtr/, 'the expiry line is not isolated twice');

// The local ASR pane reads a shared model table whose language list and size
// labels were written in Chinese. Both reached an Arabic row as Chinese text.
// The language list goes through the dictionary, and the size label is split so
// the locale writes the word and the number keeps its order.
const asr = read('LocalAsrPane.tsx');
assert.match(asr, /<span dir="auto">\{t\(m\.language\)\}<\/span>/, 'the ASR language list is translated, not printed in Chinese');
assert.match(asr, /sizeLabelText\(m\.sizeLabel, t\)/, 'the ASR size label goes through the locale');
assert.match(asr, /translate\('约 \{size\}', \{ size: isolateLtr\(match\[1\]\) \}\)/, 'the approximation is the locale\'s word and the number is isolated');

// Model identity: an id such as "claude-sonnet-4-5" has a hyphen between a
// letter and a digit, which an Arabic paragraph resolves to the right, so the id
// can paint reversed. Ids that live in their own control take dir="ltr"; an id
// sharing a line with a translated summary is isolated.
const capability = read('ModelCapabilityEditor.tsx');
assert.match(capability, /<span dir="ltr">\{modelId\}<\/span> · \{resolvedSummary\(resolved\)\}/, 'the capability model id keeps its order beside the Arabic summary');

const vendorPane = read('settingsVendorPane.tsx');
assert.match(vendorPane, /<select\n        dir="ltr"\n        value=""\n        aria-label=\{t\('选择模型'\)\}/, 'the discovered-model picker reads left to right');

const vision = read('VisionModelPane.tsx');
assert.match(vision, /<select\n                    dir="ltr"\n                    value=\{selectedProvider/, 'the vision provider picker reads left to right');
assert.match(vision, /<select\n                    dir="ltr"\n                    value=\{selectedModel\}/, 'the vision model picker reads left to right');

const packs = read('LocalModelPackPane.tsx');
assert.match(packs, /\{isolateLtr\(formatBytes\(pack\.sizeBytes\)\)\} · \{isolateLtr\(pack\.license\)\}/, 'a pack size and its licence id keep their order');
assert.match(packs, /memory: isolateLtr\(formatBytes\(pack\.recommendedMemoryBytes\)\)/, 'the recommended memory figure is isolated inside the Arabic sentence');
assert.match(packs, /done: isolateLtr\(String\(pack\.task\?\.filesDone \?\? 0\)\)/, 'the file counter is isolated so done and total keep their places');

// The performance pane lists device facts, and the MCP guide prints an endpoint
// and a JSON snippet. A URL and a JSON body are values through and through.
const performance = read('PerformancePane.tsx');
assert.match(performance, /detected\?\.gpuName \? isolateAuto\(detected\.gpuName\)/, 'a GPU name follows its own text');
assert.match(performance, /memory: isolateLtr\(String\(detected\.memoryGb\)\)|n: isolateLtr\(String\(detected\.memoryGb\)\)/, 'the memory figure keeps its order inside the Arabic sentence');

const mcp = read('McpGuide.tsx');
assert.match(mcp, /<pre dir="ltr" style=\{endpointStyle\}>\{endpoint\}<\/pre>/, 'the MCP endpoint reads left to right');
assert.match(mcp, /<pre dir="ltr" style=\{snippetStyle\}>/, 'the MCP client snippet reads left to right');

// Inline physical edges inside these panes. The rtl-audit gate watches the
// margin/padding/border/radius properties and text-align, not the offsets of a
// positioned element, so a delete button pinned with `right` sat on the wrong
// side of an Arabic row: the row reserves its inline end, which is the left in
// Arabic, while the button was pinned to the physical right and covered the name.
const styleSections = read('DesignStylePanelSections.tsx');
assert.doesNotMatch(styleSections, /position: 'absolute', right: 8/, 'the style row delete button is pinned to the inline end');
assert.match(styleSections, /insetInlineEnd: 8, top: '50%'/, 'the style row delete button follows the reading direction');
assert.match(styleSections, /position: 'fixed', insetInlineStart: 6/, 'the style panel opens at the inline start');
assert.match(styleSections, /insetInlineEnd: 4, top: '50%'/, 'the font caret sits at the end of its field');
assert.match(styleSections, /<span dir="auto" style=\{rowName\}>\{name\}<\/span>/, 'a style name follows its own text');

const skins = read('SkinPicker.tsx');
assert.match(skins, /top: 'calc\(100% \+ 6px\)', insetInlineEnd: 0/, 'the skin menu hangs from the inline end of its trigger');

const toggle = read('settingsVendorPane.tsx');
assert.match(toggle, /insetInlineStart: on \? 15 : 2/, 'the switch knob travels along the reading direction');
assert.match(toggle, /transition: 'inset-inline-start \.18s ease'/, 'the knob animates the property it moves');

// Three more values that ride inside an Arabic sentence: the app version in the
// dialog header, the voice id a preview names, and the reasoning effort a model
// default names.
const dialog = read('SettingsDialog.tsx');
assert.match(dialog, /version: isolateLtr\(formatDisplayVersion\(CURRENT_APP_VERSION\)\)/, 'the app version is isolated inside its label');

const edge = read('EdgeTtsVendorPane.tsx');
assert.match(edge, /tCount\('试听成功 · \{voice\} · \{n\} 个词时间戳', words, \{ voice: isolateLtr\(voiceId\) \}\)/, 'the voice preview counts its word timestamps and isolates the voice id');

assert.match(vendorPane, /\{ name: isolateLtr\(effort\) \}/, 'the reasoning effort is isolated inside its label');

console.log('accountIdentityBidi.verify: account values keep their order in Arabic');
