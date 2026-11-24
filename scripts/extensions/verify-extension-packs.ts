import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { openBrowser, type HeadlessBrowser } from '@remotion/renderer';
import { parseRegistry } from '../../src/library/ExtensionCenterModel.ts';
import { validatePack } from '../../src/plugins/validate.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const assetsDir = path.resolve(repoRoot, 'assets/extensions');
const registryFile = path.resolve(assetsDir, 'registry.json');

assert.ok(fs.existsSync(registryFile), 'registry.json must exist in assets/extensions/');

const registryRaw = fs.readFileSync(registryFile, 'utf8');
const registryJson = JSON.parse(registryRaw) as unknown[];
assert.ok(Array.isArray(registryJson), 'registry.json must be an array');
assert.ok(registryJson.length > 0, 'registry.json must not be empty');

// Check parseRegistry compatibility with ExtensionCenterModel
const parsedRegistry = parseRegistry(registryJson);
assert.equal(parsedRegistry.length, registryJson.length, 'All registry entries must parse successfully');

console.log(`\n=== OpenChatCut Extension Packs Verification ===\n`);
console.log(`Registry entries found: ${parsedRegistry.length}`);

type ShaderToVerify = {
  packId: string;
  itemId: string;
  itemName: string;
  type: 'transition' | 'fx' | 'lut';
  frag: string;
};

const shadersToVerify: ShaderToVerify[] = [];
const itemCountsByType: Record<string, number> = {};

for (const entry of parsedRegistry) {
  assert.ok(entry.url.startsWith('/extensions/packs/'), `Entry url must be under /extensions/packs/: ${entry.url}`);
  const packFilename = path.basename(entry.url);
  const packPath = path.resolve(assetsDir, 'packs', packFilename);
  assert.ok(fs.existsSync(packPath), `Pack file missing: ${packPath}`);

  const rawBytes = fs.readFileSync(packPath);
  const rawText = rawBytes.toString('utf8');
  const actualSha256 = crypto.createHash('sha256').update(rawText, 'utf8').digest('hex');

  assert.equal(
    actualSha256.toLowerCase(),
    entry.sha256?.toLowerCase(),
    `SHA-256 mismatch for ${entry.id}. Expected ${entry.sha256}, got ${actualSha256}`,
  );

  const packData = JSON.parse(rawText) as Record<string, unknown>;
  const valResult = validatePack(packData);
  assert.ok(valResult.ok, `validatePack failed for ${entry.id}: ${valResult.ok ? '' : valResult.errors.join('; ')}`);

  console.log(`✓ Pack [${entry.id}] "${entry.name}": sha256 OK, schema OK (${valResult.pack.items.length} items)`);

  for (const item of valResult.pack.items) {
    itemCountsByType[item.type] = (itemCountsByType[item.type] || 0) + 1;
    if (item.type === 'transition') {
      shadersToVerify.push({
        packId: entry.id,
        itemId: item.id,
        itemName: item.name,
        type: 'transition',
        frag: item.frag,
      });
    } else if (item.type === 'fx') {
      shadersToVerify.push({
        packId: entry.id,
        itemId: item.id,
        itemName: item.name,
        type: 'fx',
        frag: item.frag,
      });
      if (item.passes) {
        for (const passFrag of item.passes) {
          shadersToVerify.push({
            packId: entry.id,
            itemId: item.id,
            itemName: `${item.name} (pass)`,
            type: 'fx',
            frag: passFrag,
          });
        }
      }
    } else if (item.type === 'lut' && item.frag) {
      shadersToVerify.push({
        packId: entry.id,
        itemId: item.id,
        itemName: item.name,
        type: 'lut',
        frag: item.frag,
      });
    }
  }
}

console.log('\n--- Item Counts By Type ---');
for (const [type, count] of Object.entries(itemCountsByType)) {
  console.log(`  ${type.padEnd(14)}: ${count}`);
}
const totalItems = Object.values(itemCountsByType).reduce((a, b) => a + b, 0);
console.log(`  Total Items   : ${totalItems}`);

console.log(`\n--- GLSL WebGL2 Real Compile Probe (${shadersToVerify.length} shaders) ---`);

let browser: HeadlessBrowser | undefined;
try {
  browser = await openBrowser('chrome', { logLevel: 'error' });
  const page = await browser.newPage({
    context: () => null,
    logLevel: 'error',
    indent: false,
    pageIndex: 0,
    onBrowserLog: null,
    onLog: () => undefined,
  });

  const payload = shadersToVerify.map((s) => ({
    packId: s.packId,
    itemId: s.itemId,
    itemName: s.itemName,
    type: s.type,
    frag: s.frag,
  }));

  type CompileResult = {
    packId: string;
    itemId: string;
    itemName: string;
    ok: boolean;
    error: string | null;
  };

  const results = await page.evaluate((shaders) => {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 16;
    const gl = canvas.getContext('webgl2');
    if (!gl) {
      return [{ packId: 'system', itemId: 'gl', itemName: 'WebGL2', ok: false, error: 'WebGL2 context unavailable' }];
    }

    const vsSource = `#version 300 es
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_texCoord;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_texCoord = a_texCoord;
}
`;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    if (!vs) return [{ packId: 'system', itemId: 'vs', itemName: 'VS', ok: false, error: 'createShader failed' }];
    gl.shaderSource(vs, vsSource);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      return [{ packId: 'system', itemId: 'vs', itemName: 'VS', ok: false, error: gl.getShaderInfoLog(vs) ?? 'VS compile failed' }];
    }

    const compileOut: CompileResult[] = [];

    for (const s of shaders) {
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      if (!fs) {
        compileOut.push({ packId: s.packId, itemId: s.itemId, itemName: s.itemName, ok: false, error: 'createShader(FS) failed' });
        continue;
      }
      gl.shaderSource(fs, s.frag);
      gl.compileShader(fs);
      const fsOk = gl.getShaderParameter(fs, gl.COMPILE_STATUS);
      let compileErr: string | null = null;
      if (!fsOk) {
        compileErr = gl.getShaderInfoLog(fs) ?? 'Fragment compile failed';
      } else {
        const prog = gl.createProgram();
        if (!prog) {
          compileErr = 'createProgram failed';
        } else {
          gl.attachShader(prog, vs);
          gl.attachShader(prog, fs);
          gl.linkProgram(prog);
          if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            compileErr = gl.getProgramInfoLog(prog) ?? 'Program link failed';
          }
          gl.deleteProgram(prog);
        }
      }
      gl.deleteShader(fs);
      compileOut.push({
        packId: s.packId,
        itemId: s.itemId,
        itemName: s.itemName,
        ok: !compileErr,
        error: compileErr,
      });
    }

    return compileOut;
  }, payload);

  const passed = results.filter((r) => r.ok);
  const failed = results.filter((r) => !r.ok);

  console.log(`WebGL2 Compile Check: ${passed.length} passed, ${failed.length} failed`);

  if (failed.length > 0) {
    for (const f of failed) {
      console.error(`✗ FAIL [${f.packId}/${f.itemId}] "${f.itemName}": ${f.error}`);
    }
    assert.fail(`${failed.length} shaders failed WebGL2 compilation or linking`);
  }

  console.log(`✓ All ${passed.length} fragment shaders successfully compiled and linked in real WebGL2 context!`);
} finally {
  if (browser) {
    await browser.close({ silent: true });
  }
}

console.log(`\n=== Verification Complete: ALL CHECKS PASSED ===\n`);
