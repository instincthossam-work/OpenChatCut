// Pure generator for every committed extension artifact. Nothing is written
// here: build-extension-packs.mjs writes the returned files, and
// extension-packs-drift.verify.mjs rebuilds them in memory and compares them
// with the committed copies.
import crypto from 'node:crypto';

import { CREATIVE_EFFECTS } from './data-effects.mjs';
import { COLOR_LOOKS } from './data-luts.mjs';
import { buildTransitions, glTransitionsProvenance } from './data-transitions.mjs';
import { ZOOM_PRESETS } from './data-zooms.mjs';
import { MOTION_TEMPLATES } from './data-motion.mjs';
import { HYPERFRAMES_PACK_1, HYPERFRAMES_PACK_2, hyperframesLicenseSection } from './hyperframes/index.mjs';

/** Repo-relative paths of the generated files, in write order. */
export const PACKS_DIR = 'assets/extensions/packs';
export const REGISTRY_FILE = 'assets/extensions/registry.json';
export const LICENSES_FILE = 'assets/extensions/LICENSES.md';
export const BUILTIN_TEMPLATES_FILE = 'assets/templates/arabic-motion-templates.json';

const json = (value) => JSON.stringify(value, null, 2) + '\n';

function packEntries(transitions) {
  const { pack1Items, pack2Items } = transitions;
  return [
    {
      pack: {
        format: 'openchatcut-plugin@1',
        id: 'transitions-pack-1',
        name: 'انتقالات سينمائية - الجزء الأول',
        version: '1.0.0',
        author: 'Arabic Studio',
        description: 'مجموعة أولى من الانتقالات السينمائية المتنوعة — Cinematic Transitions Part 1',
        items: pack1Items,
      },
      categories: ['transition'],
    },
    {
      pack: {
        format: 'openchatcut-plugin@1',
        id: 'transitions-pack-2',
        name: 'انتقالات سينمائية - الجزء الثاني',
        version: '1.0.0',
        author: 'Arabic Studio',
        description: 'مجموعة ثانية من الانتقالات الإبداعية المتنوعة — Cinematic Transitions Part 2',
        items: pack2Items,
      },
      categories: ['transition'],
    },
    {
      pack: {
        format: 'openchatcut-plugin@1',
        id: 'effects-pack',
        name: 'مؤثرات بصرية إبداعية',
        version: '1.0.0',
        author: 'Arabic Studio',
        description: 'حزمة شاملة من المؤثرات البصرية الحديثة بأسلوب كاب كات — Creative Video Effects',
        items: CREATIVE_EFFECTS.map((it) => ({ type: 'fx', ...it })),
      },
      categories: ['fx'],
    },
    {
      pack: {
        format: 'openchatcut-plugin@1',
        id: 'luts-pack',
        name: 'فلاتر وتدرجات لونية',
        version: '1.0.0',
        author: 'Arabic Studio',
        description: 'مجموعة تدرجات لونية سينمائية احترافية للمشاهد وصناع المحتوى — Cinematic Color Looks',
        items: COLOR_LOOKS.map((it) => ({ type: 'lut', ...it })),
      },
      categories: ['lut'],
    },
    {
      pack: {
        format: 'openchatcut-plugin@1',
        id: 'zooms-pack',
        name: 'حركات التكبير والانقضاض',
        version: '1.0.0',
        author: 'Arabic Studio',
        description: 'حركات زووم وبنش وكين بيرنز إيقاعية جاهزة لمونتاج الفيديوهات — Dynamic Zoom Motion',
        items: ZOOM_PRESETS.map((it) => ({ type: 'zoom', ...it })),
      },
      categories: ['zoom'],
    },
    {
      pack: {
        format: 'openchatcut-plugin@1',
        id: 'motion-pack',
        name: 'عناوين ونصوص متحركة — Motion & Titles',
        version: '1.0.0',
        author: 'Arabic Studio',
        description: 'حزمة عناوين نيون، شاشات كاميرات HUD، أشرطة إخبارية، وبطاقات اشتراك وتقييم — Kinetic Typography & Overlays',
        items: MOTION_TEMPLATES.map((it) => ({ type: 'mg-template', ...it })),
      },
      categories: ['mg'],
    },
    {
      // Installable library only (Extension Center); not imported by src/editor/initial.ts.
      pack: HYPERFRAMES_PACK_1,
      categories: ['mg'],
    },
    {
      // Batch 2 (Arabic-first), installable like part 1.
      pack: HYPERFRAMES_PACK_2,
      categories: ['mg'],
    },
  ];
}

// Built-in copy of the motion pack (Tpl shape, imported by src/editor/initial.ts).
const builtinMotionTemplates = () => MOTION_TEMPLATES.map((t) => ({
  id: t.id,
  name: t.name,
  description: t.desc,
  category: t.category,
  width: t.width,
  height: t.height,
  fps: 30,
  durationInFrames: t.durationInFrames,
  thumb: null,
  props: t.props,
  propSchema: t.propSchema,
  code: t.code,
}));

function glTransitionsSection(transitions) {
  const { allConverted, skippedItems } = transitions;
  const src = glTransitionsProvenance();
  const bsd = allConverted.filter((c) => /^BSD/.test(c.upstream.license));
  let md = `## Upstream Transitions (gl-transitions)

Transitions included in \`transitions-pack-1\` and \`transitions-pack-2\` are converted from the open-source [gl-transitions](${src.repository}) project.
Every included transition is under a verified permissive open-source license (MIT, BSD-2-Clause, or BSD-3-Clause).

- ${src.copyright} (MIT; the per-transition author is in the attribution table below).
- BSD-licensed entries keep their own copyright line and full license text verbatim in the
  header comment of their \`frag\` shader: ${bsd.map((c) => `\`${c.item.id}\` (${c.upstream.license}, ${c.upstream.author})`).join(', ')}.

### Provenance of the vendored source

- Source file: \`${src.vendorFile}\` (${src.entries} entries, sha256 \`${src.sha256}\`).
- Upstream: ${src.repository} — the file has the shape of the project's generated \`gl-transitions.json\` collection.
- Upstream commit / release: ${src.commit ?? `unknown — vendored on ${src.vendoredOn}`}.
- Most recent upstream \`updatedAt\` recorded in the file: ${src.latestUpdatedAt}.

### Skipped Upstream Transitions

The following upstream entries were skipped because they require external texture samplers not supported by dual-input transitions:
${skippedItems.map(s => `- **${s.name}**: ${s.reason}`).join('\n')}

No transitions were skipped due to non-permissive licenses (all 125 upstream entries use permissive licenses).

### Included Transitions Attribution Table

| Item ID | Original Name | Arabic Name | Author | License |
| :--- | :--- | :--- | :--- | :--- |
`;
  for (const item of allConverted) {
    md += `| \`${item.item.id}\` | ${item.upstream.name} | ${item.item.name} | ${item.upstream.author} | ${item.upstream.license} |\n`;
  }
  return md;
}

function licensesMd(transitions) {
  const { pack1Items, pack2Items } = transitions;
  return `# OpenChatCut Extension Library Licenses

This directory contains creative extension packs (transitions, effects, color looks, zoom animations, motion-graphics templates) for OpenChatCut.

## Pack Licensing Summary

| Pack ID | Name | Type | Items | License |
| :--- | :--- | :--- | :--- | :--- |
| \`transitions-pack-1\` | انتقالات سينمائية - الجزء الأول | transition | ${pack1Items.length} | Permissive (MIT / BSD) via gl-transitions |
| \`transitions-pack-2\` | انتقالات سينمائية - الجزء الثاني | transition | ${pack2Items.length} | Permissive (MIT / BSD) via gl-transitions |
| \`effects-pack\` | مؤثرات بصرية إبداعية | fx | ${CREATIVE_EFFECTS.length} | MIT (Original Work) |
| \`luts-pack\` | فلاتر وتدرجات لونية | lut | ${COLOR_LOOKS.length} | MIT (Original Work) |
| \`zooms-pack\` | حركات التكبير والانقضاض | zoom | ${ZOOM_PRESETS.length} | MIT (Original Work) |
| \`motion-pack\` | عناوين ونصوص متحركة | mg-template | ${MOTION_TEMPLATES.length} | MIT (Original Work), except \`mg-camcorder-hud\`: Apache-2.0 (derived from HyperFrames) |
| \`${HYPERFRAMES_PACK_1.id}\` | ${HYPERFRAMES_PACK_1.name} | mg-template | ${HYPERFRAMES_PACK_1.items.length} | Apache-2.0 (HyperFrames by HeyGen, modified) |
| \`${HYPERFRAMES_PACK_2.id}\` | ${HYPERFRAMES_PACK_2.name} | mg-template | ${HYPERFRAMES_PACK_2.items.length} | Apache-2.0 (HyperFrames by HeyGen, modified) |

---

## Original Works Statement

The following packs and all their shader code, procedural mathematical formulas, and animation envelopes are original works written from scratch for the OpenChatCut video editor by Arabic Studio:
- **Effects Pack** (\`effects-pack\`): 42 original single-input WebGL2 fragment shaders.
- **Color Looks Pack** (\`luts-pack\`): 30 original procedural color grading formulas.
- **Zoom/Motion Pack** (\`zooms-pack\`): 20 original keyframe envelopes and motion curves.
- **Motion Graphics Pack** (\`motion-pack\`): ${MOTION_TEMPLATES.length - 1} original Remotion animated titles and overlays (\`mg-camcorder-hud\` is a HyperFrames derivative; see the HyperFrames section).

These works contain NO copied code from GPL, AGPL, CC-NC, or unknown proprietary assets (CapCut, Adobe, etc.). They are licensed under the permissive MIT License.

---

## Fonts

Arabic text in \`motion-pack\`, \`${HYPERFRAMES_PACK_1.id}\` and \`${HYPERFRAMES_PACK_2.id}\` prefers **Cairo**, which is bundled with the
editor rather than with these packs: \`assets/fonts/cairo/\` — Copyright 2009 The Cairo Project Authors
(<https://github.com/Gue3bara/Cairo>), licensed under the SIL Open Font License 1.1, from
[google/fonts](https://github.com/google/fonts/tree/main/ofl/cairo). The full notice is in
\`assets/fonts/cairo/Cairo-License.txt\` and the font is listed in \`assets/fonts/LICENSES.md\`.
The packs reference the font by family name only and redistribute no font files.

---

${glTransitionsSection(transitions)}
---

${hyperframesLicenseSection()}
---

## MIT License

Copyright holders of the MIT-licensed content in this directory:

- Copyright (c) Arabic Studio — the original works listed in the Original Works Statement.
- ${glTransitionsProvenance().copyright} — the MIT-licensed gl-transitions entries (per-transition authors in the attribution table).

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
}

/**
 * Every generated artifact as `{ path: repo-relative, content: exact text }`,
 * plus the pack list for logging. Deterministic: same sources → same bytes.
 */
export function buildExtensionOutputs() {
  const transitions = buildTransitions();
  const packs = packEntries(transitions);
  const files = [];
  const registry = [];
  for (const entry of packs) {
    const content = json(entry.pack);
    files.push({ path: `${PACKS_DIR}/${entry.pack.id}.json`, content });
    registry.push({
      id: entry.pack.id,
      name: entry.pack.name,
      description: entry.pack.description,
      author: entry.pack.author,
      version: entry.pack.version,
      url: `/extensions/packs/${entry.pack.id}.json`,
      sha256: crypto.createHash('sha256').update(content, 'utf8').digest('hex'),
      categories: entry.categories,
    });
  }
  const builtin = builtinMotionTemplates();
  files.push({ path: REGISTRY_FILE, content: json(registry) });
  files.push({ path: BUILTIN_TEMPLATES_FILE, content: json(builtin) });
  files.push({ path: LICENSES_FILE, content: licensesMd(transitions) });
  return { files, packs: packs.map((entry) => entry.pack), registry, builtinCount: builtin.length };
}
