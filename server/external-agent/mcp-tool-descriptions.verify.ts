// MCP-surface tool descriptions and server instructions follow the interface
// language: ar gets Arabic for the control/session/offline wording, the
// appended scope suffixes and the injected id properties, while zh/en keep
// the original English byte-identical. Editor tools' own descriptions are
// canonical model instructions and stay untouched apart from the suffix.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import {
  EXTERNAL_SESSION_TOOLS,
  externalDraftSchemas,
  externalRealSchemas,
  type ExternalRegisteredTool,
} from '../../src/agent/external-tool-shape.ts';
import { MCP_CONTROL_TOOLS } from './mcp-controls.ts';
import { mcpServerInstructions } from './mcp-instructions.ts';
import { localizeMcpTool } from './mcp-tool-descriptions.ts';
import { offlineExternalToolSchemas } from './offline-tools.ts';

const ARABIC = /[\u0600-\u06ff]/;

function asTool(tool: ExternalRegisteredTool): Tool {
  return {
    name: tool.name,
    description: tool.description,
    annotations: tool.annotations,
    inputSchema: tool.input_schema as Tool['inputSchema'],
  };
}

const surfaceTools: Tool[] = [
  ...MCP_CONTROL_TOOLS,
  ...EXTERNAL_SESSION_TOOLS.map(asTool),
  ...offlineExternalToolSchemas()
    .filter((tool) => ['begin_edit_session', 'review_edit_session', 'edit_captions'].includes(tool.name))
    .map(asTool),
];
assert.equal(surfaceTools.length, 5 + 6 + 3);

for (const tool of surfaceTools) {
  const arabic = localizeMcpTool(tool, 'ar');
  assert.ok(ARABIC.test(arabic.description ?? ''), `ar description not Arabic: ${tool.name}`);
  assert.notEqual(arabic.description, tool.description, `ar description unchanged: ${tool.name}`);
  for (const locale of ['zh', 'en', 'it', 'ru'] as const) {
    assert.equal(localizeMcpTool(tool, locale), tool, `${locale} must be untouched: ${tool.name}`);
  }
  // Known property descriptions localize; unknown ones pass through.
  const properties = (arabic.inputSchema.properties ?? {}) as Record<string, { description?: string }>;
  for (const name of ['editSessionId', 'clientName', 'approvalMode', 'reuseExisting', 'summary']) {
    if (properties[name]?.description) {
      assert.ok(ARABIC.test(properties[name].description), `ar property not Arabic: ${tool.name}.${name}`);
    }
  }
}

// The injected editorProjectId selector localizes wherever it appears.
const withSelector: Tool = {
  name: 'read_timeline',
  description: 'Read the current timeline.',
  inputSchema: {
    type: 'object',
    properties: {
      editorProjectId: {
        type: 'string',
        description: 'OpenChatCut project id. It must match the project bound to this MCP transport session.',
      },
    },
  },
};
const selectorArabic = localizeMcpTool(withSelector, 'ar');
const selectorProperty = (selectorArabic.inputSchema.properties as Record<string, { description?: string }>).editorProjectId;
assert.ok(ARABIC.test(selectorProperty?.description ?? ''));
assert.equal(selectorArabic.description, withSelector.description);

// Scope suffixes appended to editor tools localize; the body stays canonical.
const sample = { name: 'read_timeline', description: 'Read the current timeline.', input_schema: { type: 'object' as const, properties: {} } };
const [draftRead] = externalDraftSchemas([sample]).map(asTool);
const draftArabic = localizeMcpTool(draftRead!, 'ar');
assert.ok(draftArabic.description?.startsWith('Read the current timeline. '), draftArabic.description);
assert.ok(draftArabic.description?.includes('يقرأ مسودة جلسة التحرير'), draftArabic.description);
assert.ok(!draftArabic.description?.includes('Reads the edit-session draft'), draftArabic.description);

const [draftEdit] = externalDraftSchemas([{ ...sample, name: 'move_item' }]).map(asTool);
assert.ok(localizeMcpTool(draftEdit!, 'ar').description?.includes('يحرّر مسودة جلسة التحرير'));

const [designStyle] = externalDraftSchemas([{ ...sample, name: 'manage_design_style' }]).map(asTool);
const designArabic = localizeMcpTool(designStyle!, 'ar').description ?? '';
assert.ok(designArabic.includes('إجراءات القراءة وProjectDoc'), designArabic);
assert.ok(!designArabic.includes('owned-library writes'), designArabic);

const [real] = externalRealSchemas([{ ...sample, name: 'export_project' }]).map(asTool);
const realArabic = localizeMcpTool(real!, 'ar').description ?? '';
assert.ok(realArabic.includes('يعمل على المشروع الحي'), realArabic);
assert.ok(!realArabic.includes('Acts on the live project'), realArabic);

// Instructions: ar Arabic with identifiers intact, zh/en original English.
for (const mode of ['progressive', 'compatibility'] as const) {
  const arabic = mcpServerInstructions('1.2.3', mode, 'ar');
  assert.ok(ARABIC.test(arabic), `ar instructions not Arabic: ${mode}`);
  assert.ok(arabic.includes('target_project') && arabic.includes('begin_edit_session'));
  assert.ok(!arabic.includes('Bind this MCP transport'), arabic);
  assert.equal(
    mcpServerInstructions('1.2.3', mode, 'zh'),
    mcpServerInstructions('1.2.3', mode, 'en'),
  );
  assert.ok(mcpServerInstructions('1.2.3', mode, 'en').includes('Bind this MCP transport'));
}

// The catalog actually applies the localization.
const catalog = readFileSync(new URL('./mcp-tool-catalog.ts', import.meta.url), 'utf8');
assert.ok(catalog.includes('localizeMcpTool(tool)'), 'mcp-tool-catalog must localize catalog tools');

console.log('mcp-tool-descriptions.verify ok: 14 surface tools + suffixes + instructions localized for ar, zh/en untouched');
