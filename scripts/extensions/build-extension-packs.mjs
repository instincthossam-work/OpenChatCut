#!/usr/bin/env node
// Writes the generated extension artifacts (packs, registry.json, LICENSES.md,
// the built-in arabic-motion-templates.json). The content itself comes from
// extension-outputs.mjs, which extension-packs-drift.verify.mjs also uses to
// check the committed copies are current.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildExtensionOutputs } from './extension-outputs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

const { files, packs, registry, builtinCount } = buildExtensionOutputs();
for (const file of files) {
  const target = path.resolve(repoRoot, file.path);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, file.content, 'utf8');
}

console.log('Successfully built extension packs:');
for (const pack of packs) {
  console.log(`  - [${pack.id}] ${pack.name}: ${pack.items.length} items`);
}
console.log(`Generated assets/extensions/registry.json (${registry.length} entries)`);
console.log('Generated assets/extensions/LICENSES.md');
console.log(`Generated assets/templates/arabic-motion-templates.json (${builtinCount} templates)`);
