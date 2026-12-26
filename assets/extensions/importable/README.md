# Shortform Creators: importable transition and effect library

**Import now or later:** download [shortform-creators-pack.json](./shortform-creators-pack.json) (SHA-256 `e52c22473aef47d7a5f5f9b08b9fe8a273e5e4b768666ab81f51dc3092097e84`). In OpenChatCut open Extension Center, select **local install**, and choose the JSON file. This is the same `openchatcut-plugin@1` format that the existing installer accepts. The pack is **not** added to the built-in Discover registry, so it cannot create duplicates until deliberately imported. Keep the [MIT notice](./LICENSE-creators.txt); the notice is also included inside every shader.

## The new slice

| Kind | Name | Cost per pixel |
|---|---|---|
| Transition | Ribbon Sweep / شرائط متعاكسة | 2 texture samples |
| Transition | Tile Cascade / مربعات متتابعة | 2 |
| Transition | Amber Line / خط ضوء كهرماني | 2 |
| Transition | Corner Bloom / انفتاح من الزاوية | 2 |
| Effect | Editorial Poster / ملصق تحريري | 1 |
| Effect | Copper Shadows / ظلال نحاسية | 1 |
| Effect | Paper Grain / حبيبات ورقية | 1 |
| Effect | Soft Spotlight / إضاءة استوديو | 1 |

These are original procedural shaders. No CapCut source, vendor assets, network dependencies, music, LUT images, or external texture samplers. The transitions preserve exact outgoing/incoming at normalized progress 0/1; all effects have intensity 0–1 and preserve premultiplied alpha. Cost counts describe source-level texture samples per fragment, **not measured performance**. The project currently carries transition duration metadata but its library click path uses the editor default; duration can be adjusted on the timeline.

## Existing library and candidate sources

Current repository first-party and vendored packs already provide a head start. [Existing extension licensing report](../LICENSES.md) counts 122 permissively licensed GL transitions (61 + 61), 42 original effects, 30 procedural LUTs and 20 zooms. They already have native pack registration and real compile checks. Reuse those sets rather than importing duplicate copies.

| Source | Licensing and compatibility | Decision |
|---|---|---|
| [GL Transitions](https://github.com/gl-transitions/gl-transitions) and [upstream license](https://github.com/gl-transitions/gl-transitions/blob/master/LICENSE) | MIT by default; individual headers can override (BSD in the existing vendor). Commercial use permitted subject to notices/conditions. The repo vendor provenance records a file hash, while the upstream revision is unknown; do not infer it. Existing converter ports shaders to OpenChatCut's WebGL2 dual-input contract. Some shaders need external samplers and are correctly excluded. | Reuse the two existing packs; only import new, nonduplicate entries after recording exact revision, author, per-file license and compile/pixel evidence. |
| [Khronos WebGL2](https://registry.khronos.org/webgl/specs/latest/2.0/) | GLSL ES 3.00 is the format expected by the current GPU runtime. A compatibility standard is not a source of ready-made assets. | Use original procedural WebGL2 GLSL through the current plugin boundary, as in this pack. |
| [FFmpeg xfade/filter docs](https://ffmpeg.org/ffmpeg-filters.html#xfade), [license](https://ffmpeg.org/legal.html) | FFmpeg is LGPL by default, GPL when certain optional components are enabled; commercial redistribution must fulfill the actual build's license and applicable codec/patent obligations. xfade takes two CFR inputs with matching resolution, format, frame rate and time base. Its filters are not directly installable WebGL GLSL. | Keep as a future native export/benchmark route, not a claimed drop-in asset library; avoid new native dependencies or duplicating current editor rendering. |
| CapCut assets and proprietary templates | No rights or redistribution license established for proprietary vendor assets. | Not copied or scraped. Use independently authored effects or verified open sources. |

The MIT exception in this directory covers **these shader assets**, not the editor itself. OpenChatCut's own [repository license](../../../LICENSE) is AGPLv3. Commercial deployment and redistribution of the full editor require separate compliance; this pack does not relicense it.

## Verification

`scripts/extensions/verify-extension-packs.ts` checks the exact local import schema, maps items through production `fxDefOf/transitionDefOf` and verifies namespaced runtime identities and byte-identical shader snapshots. The existing real WebGL2 compile/link probe now includes the manual pack and draws 16×16 synthetic pixels for transition endpoints/middle and FX zero/full intensity and alpha. This is a bounded GPU correctness probe, not a 1080p FPS/latency guarantee, full Editor import/undo/export proof, or verification on every device.

Next acceptance: install this JSON on an isolated editor; show each entry in the gallery, preview/apply one transition to an adjacent seam and one FX to a silent visual clip, undo/redo, export 9:16, reopen and verify the effects remain after restart. No external media/accounts needed.
