// Dates shown in the interface follow the interface language. Without a locale
// argument these fell back to the OS locale, so an Arabic interface on an
// English system printed English month names and English date order.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const SITES: ReadonlyArray<readonly [string, RegExp, string]> = [
  ['../components/chat/AgentChangeLogMenu.tsx', /toLocaleString\(documentLocaleTag\(\)\)/, 'agent change-log timestamp'],
  ['../components/chat/AgentRunInspector.tsx', /toLocaleString\(documentLocaleTag\(\)\)/, 'run inspector timestamp'],
  ['../components/settings/XaiOauthVendorPane.tsx', /toLocaleString\(documentLocaleTag\(\)\)/, 'session expiry'],
  ['../library/ExtensionInstalled.tsx', /toLocaleDateString\(documentLocaleTag\(\)\)/, 'extension install date'],
];

for (const [rel, pattern, label] of SITES) {
  const src = readFileSync(new URL(rel, import.meta.url), 'utf8');
  assert.ok(pattern.test(src), `${label} formats with the interface language`);
  assert.ok(src.includes("documentLocaleTag"), `${rel} imports the helper`);
}

console.log(`localeDateFormat.verify: ${SITES.length} date sites follow the interface language`);
