// Editor tool descriptions are canonical English model instructions shared
// verbatim with the built-in agent and the MCP catalog (see
// server/external-agent/mcp-tool-descriptions.ts). A raw Chinese description
// (install_skill / run_skill_script shipped that way) is a defect, not a
// locale: guard against it returning. The only CJK allowed is the short
// example fragments below — Chinese font names, sample search queries, and
// quoted UI labels inside otherwise-English descriptions. Adding a new CJK
// example means extending this list consciously; anything else fails.
import assert from 'node:assert/strict';
import { ASK_MODE_TOOL_SCHEMAS } from '../ask-mode-tools';
import { TOOL_SCHEMAS } from '../tools';

const CJK = /[㐀-䶿一-鿿豈-﫿]/;
const ALLOWED_CJK_FRAGMENTS: readonly string[] = [
  '还原全部', // manage_transcript: quoted Transcript panel button label
  '字幕显示', // edit_captions: quoted toolbar label
  '思源黑体', // search_fonts: Chinese font name example
  '得意黑', // search_fonts: Chinese font name example
  '抖音美好体', // search_fonts: Chinese font name example
  '背景音乐音量', // search_content: sample query example
  '字幕样式', // search_content: sample query example
  '黄昏的海边', // search_content: sample query example
  '粗剪完成', // manage_versions: sample checkpoint name example
];

function collectDescriptions(value: unknown, path: string, out: [string, string][]): void {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    if (key === 'description' && typeof child === 'string') out.push([path, child]);
    else collectDescriptions(child, `${path}.${key}`, out);
  }
}

let checked = 0;
for (const tool of [...TOOL_SCHEMAS, ...ASK_MODE_TOOL_SCHEMAS]) {
  const descriptions: [string, string][] = [];
  collectDescriptions(tool, tool.name, descriptions);
  for (const [path, description] of descriptions) {
    checked += 1;
    let stripped = description;
    for (const fragment of ALLOWED_CJK_FRAGMENTS) stripped = stripped.split(fragment).join('');
    assert.ok(!CJK.test(stripped), `raw CJK in tool description at ${path}: ${description.slice(0, 160)}`);
  }
}
assert.ok(checked > TOOL_SCHEMAS.length + ASK_MODE_TOOL_SCHEMAS.length, `expected nested property descriptions too, checked ${checked}`);

// The two formerly-Chinese descriptions keep every constraint in English.
const install = TOOL_SCHEMAS.find((tool) => tool.name === 'install_skill');
assert.ok(install, 'install_skill schema missing');
for (const needle of ['~/.openchatcut/skills/<slug>/', 'SKILL.md', 'references/scripts/assets/examples', '/skill:<slug>', 'owner/repo']) {
  assert.ok(install.description?.includes(needle), `install_skill description lost: ${needle}`);
}
const installProps = install.input_schema.properties as Record<string, { description?: string }>;
assert.ok(installProps.slug?.description?.includes('kebab-case'), 'install_skill slug must keep kebab-case');

const runScript = TOOL_SCHEMAS.find((tool) => tool.name === 'run_skill_script');
assert.ok(runScript, 'run_skill_script schema missing');
for (const needle of ['bash/sh/node/npm/npx/python3/python/uv/uvx/ffmpeg/ffprobe/mkdir/cp/chmod', '60s', '120s', '512KB']) {
  assert.ok(runScript.description?.includes(needle), `run_skill_script description lost: ${needle}`);
}
const runProps = runScript.input_schema.properties as Record<string, { description?: string }>;
assert.ok(runProps.timeout?.description?.includes('60000'), 'run_skill_script timeout must keep default');
assert.ok(runProps.timeout?.description?.includes('120000'), 'run_skill_script timeout must keep max');

console.log(`tool-descriptions.verify ok: ${checked} descriptions across ${TOOL_SCHEMAS.length + ASK_MODE_TOOL_SCHEMAS.length} tools, no raw CJK outside ${ALLOWED_CJK_FRAGMENTS.length} allowed example fragments`);
