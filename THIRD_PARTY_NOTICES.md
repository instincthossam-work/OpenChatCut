# Third-party notices

OpenChatCut itself is licensed under the GNU AGPL v3 (see [`LICENSE`](LICENSE)).
Some bundled content comes from, or is derived from, third-party works under
their own licenses. The full attributions and license texts live next to that
content:

- [`assets/extensions/LICENSES.md`](assets/extensions/LICENSES.md) — extension packs
  (transitions, effects, color looks, zooms, motion-graphics templates), including
  the gl-transitions attribution table (MIT / BSD-2-Clause / BSD-3-Clause, with the
  provenance of the vendored source) and the HyperFrames attribution and statement
  of changes (Apache-2.0, full text in
  [`assets/extensions/LICENSE-Apache-2.0-HyperFrames.txt`](assets/extensions/LICENSE-Apache-2.0-HyperFrames.txt)).
- [`assets/fonts/LICENSES.md`](assets/fonts/LICENSES.md) — bundled fonts (SIL OFL 1.1
  and publisher terms), including Cairo, which the Arabic templates use.

## Apache-2.0 content shipped in the core editor

The built-in motion-graphics template **`mg-camcorder-hud`** ("شاشة كاميرا
كلاسيكية — Camcorder HUD") is substantially derived from HyperFrames
`registry/blocks/camcorder-hud` (<https://github.com/heygen-com/hyperframes>,
commit `1428f87`), Copyright 2026 HeyGen, Inc., licensed under the Apache License,
Version 2.0. It was re-implemented by Arabic Studio as a Remotion React template.
It is part of the core editor, not only the optional pack: its source is
`scripts/extensions/data-motion.mjs`, and it is generated into
`assets/templates/arabic-motion-templates.json`, which `src/editor/initial.ts`
imports. The same Apache-2.0 terms and attribution apply to the installable
`hyperframes-pack-1` library. HyperFrames ships no NOTICE file at that commit.
