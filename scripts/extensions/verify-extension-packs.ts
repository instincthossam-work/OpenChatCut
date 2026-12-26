import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { openBrowser, type HeadlessBrowser } from '@remotion/renderer';
import { parseRegistry } from '../../src/library/ExtensionCenterModel.ts';
import { validatePack } from '../../src/plugins/validate.ts';
import { fxDefOf, transitionDefOf } from '../../src/plugins/store.ts';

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

// Manually importable pack: same validation boundary and same real WebGL2 probe as bundled packs.
const creatorPath = path.resolve(assetsDir, 'importable/shortform-creators-pack.json');
const creators = validatePack(JSON.parse(fs.readFileSync(creatorPath, 'utf8')));
assert.ok(creators.ok, creators.ok ? '' : creators.errors.join('; '));
assert.equal(creators.pack.id, 'shortform-creators-pack');
assert.equal(creators.pack.items.filter((item) => item.type === 'transition').length, 4);
assert.equal(creators.pack.items.filter((item) => item.type === 'fx').length, 4);
for (const item of creators.pack.items) {
  assert.ok(item.type === 'transition' || item.type === 'fx');
  assert.ok(!item.thumb, 'no remote thumbnail or asset dependencies');
  const runtimeDef = item.type === 'transition' ? transitionDefOf(creators.pack, item) : fxDefOf(creators.pack, item);
  assert.equal(runtimeDef.id, `plugin:${creators.pack.id}/${item.id}`);
  assert.equal(runtimeDef.frag, item.frag, 'runtime snapshot preserves shader and embedded license');
  shadersToVerify.push({ packId: creators.pack.id, itemId: item.id, itemName: item.name, type: item.type, frag: item.frag });
  itemCountsByType[item.type] = (itemCountsByType[item.type] || 0) + 1;
}
console.log('✓ Manual creator pack validated: 4 transitions + 4 FX');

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

    // The new creator pack must also produce visible pixels (not only compile).
    const creatorProbe = {
      pixels(prog: WebGLProgram, kind: string): string | null {
        gl.useProgram(prog);
        const vertices = gl.createBuffer()!;
        const uvs = gl.createBuffer()!;
        const textures: WebGLTexture[] = [];
        const a = [22, 62, 94, 128];
        const b = [191, 37, 87, 255];
        // Object methods serialize without esbuild's external __name helper.
        const ops = {
          close(x: number, y: number) { return Math.abs(x - y) <= 1; },
          upload(name: string, values: number[]) {
            const attribute = gl.getAttribLocation(prog, name);
            gl.bindBuffer(gl.ARRAY_BUFFER, name === 'a_position' ? vertices : uvs);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(attribute);
            gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
          },
          texture(name: string, unit: number, rgba: number[]) {
            const tex = gl.createTexture()!;
            textures.push(tex);
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
            gl.uniform1i(gl.getUniformLocation(prog, name), unit);
          },
          draw(uniform: string, value: number) {
            gl.uniform1f(gl.getUniformLocation(prog, uniform), value);
            gl.viewport(0, 0, 16, 16);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            const rgba = new Uint8Array(16 * 16 * 4);
            gl.readPixels(0, 0, 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
            return rgba;
          },
          matches(rgba: Uint8Array, expected: number[]) { return rgba.every((v, i) => ops.close(v, expected[i % 4]!)); },
        };
        try {
          ops.upload('a_position', [-1, -1, 1, -1, -1, 1, 1, 1]);
          ops.upload('a_texCoord', [0, 0, 1, 0, 0, 1, 1, 1]);
          if (kind === 'transition') {
            ops.texture('u_outgoing', 0, a); ops.texture('u_incoming', 1, b);
            if (!ops.matches(ops.draw('u_progress', 0), a)) return 'transition start does not preserve outgoing pixels';
            if (!ops.matches(ops.draw('u_progress', 1), b)) return 'transition end does not preserve incoming pixels';
            const mid = ops.draw('u_progress', 0.5);
            if (ops.matches(mid, a) || ops.matches(mid, b)) return 'transition middle is identical to an endpoint';
          } else {
            ops.texture('u_input', 0, a);
            if (!ops.matches(ops.draw('u_amount', 0), a)) return 'zero intensity is not identity';
            const styled = ops.draw('u_amount', 1);
            if (ops.matches(styled, a)) return 'full intensity is identity';
            if (!styled.every((v, i) => i % 4 === 3 ? ops.close(v, a[3]!) : v <= a[3]! + 1)) return 'FX alpha is not preserved/premultiplied';
          }
          return gl.getError() === gl.NO_ERROR ? null : 'WebGL error during pixel probe';
        } finally {
          for (const name of ['a_position', 'a_texCoord']) gl.disableVertexAttribArray(gl.getAttribLocation(prog, name));
          gl.deleteBuffer(vertices); gl.deleteBuffer(uvs);
          for (const tex of textures) gl.deleteTexture(tex);
        }
      },
    };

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
          } else if (s.packId === 'shortform-creators-pack') {
            compileErr = creatorProbe.pixels(prog, s.type);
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
