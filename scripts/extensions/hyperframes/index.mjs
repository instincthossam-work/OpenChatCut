// HyperFrames → OpenChatCut port: selection, provenance and pack assembly.
//
// HyperFrames (https://github.com/heygen-com/hyperframes, Apache-2.0, commit
// 1428f87) ships HTML compositions animated by paused GSAP timelines. OpenChatCut
// templates are sandboxed Remotion components, so every selected item is
// re-implemented by hand in the category files below; nothing from upstream is
// vendored and nothing is fetched at run time. build-extension-packs.mjs emits
// the result as the installable assets/extensions/packs/hyperframes-pack-1.json
// and hyperframes-pack-2.json (not built-ins: src/editor/initial.ts imports neither).
//
// To port another batch: add template files/entries, append the selection to a
// new HF_BATCH_n list (continue from HF_NEXT_CANDIDATES), and emit a new pack.
import { BEAT_SYNC } from './beat-sync.mjs';
import { BROADCAST } from './broadcast.mjs';
import { CHARTS } from './charts.mjs';
import { COMPARE_DATA } from './compare-data.mjs';
import { COUNTERS } from './counters.mjs';
import { CTA_SOCIAL } from './cta-social.mjs';
import { EMPHASIS } from './emphasis.mjs';
import { HUD_BACKGROUNDS } from './hud-backgrounds.mjs';
import { LOWER_THIRDS } from './lower-thirds.mjs';
import { ROLLING_COUNTERS } from './rolling-counters.mjs';
import { HF_LICENSE_SKIPS } from './skips.mjs';
import { SOCIAL_CARDS } from './social-cards.mjs';
import { TEXT_EFFECTS } from './text-effects.mjs';
import { TITLES } from './titles.mjs';

export const HYPERFRAMES_SOURCE = {
  project: 'HyperFrames',
  repository: 'https://github.com/heygen-com/hyperframes',
  commit: '1428f87',
  license: 'Apache-2.0',
  copyright: 'Copyright 2026 HeyGen, Inc.',
  licenseFile: 'LICENSE-Apache-2.0-HyperFrames.txt',
};

// Batch 1, in pack order: [HyperFrames item, type, OpenChatCut template id].
export const HF_BATCH_1 = [
  ['lt-kicker-name', 'block', 'hf-lt-kicker-name'],
  ['lt-clean-bar', 'block', 'hf-lt-clean-bar'],
  ['lt-soft-pill', 'block', 'hf-lt-soft-pill'],
  ['lt-mask-reveal', 'block', 'hf-lt-mask-reveal'],
  ['lt-color-block', 'block', 'hf-lt-color-block'],
  ['lt-neon-border', 'block', 'hf-lt-neon-border'],
  ['news-ticker', 'block', 'hf-news-ticker'],
  ['headline-slam', 'component', 'hf-headline-slam'],
  ['per-word-rise', 'component', 'hf-per-word-rise'],
  ['titlecard-lockup', 'component', 'hf-titlecard-lockup'],
  ['typewriter', 'component', 'hf-typewriter'],
  ['scramble-reveal', 'component', 'hf-scramble-reveal'],
  ['split-flap-board', 'block', 'hf-split-flap-board'],
  ['marker-highlight', 'component', 'hf-marker-highlight'],
  ['mk-callout-highlight', 'block', 'hf-mk-callout-highlight'],
  ['cta-close', 'component', 'hf-cta-close'],
  ['yt-comment-card', 'block', 'hf-yt-comment-card'],
  ['count-up', 'component', 'hf-count-up'],
  ['star-rating-fill', 'component', 'hf-star-rating-fill'],
  ['conic-progress-ring', 'component', 'hf-conic-progress-ring'],
  ['mk-line-graph', 'block', 'hf-mk-line-graph'],
  ['mk-progress-stat', 'block', 'hf-mk-progress-stat'],
  ['telemetry-hud', 'component', 'hf-telemetry-hud'],
  ['aurora-drift', 'component', 'hf-aurora-drift'],
];

// Batch 2 (Arabic-first: Egyptian Arabic defaults, Cairo-first stacks, RTL mirroring,
// optional Arabic-Indic numerals): beat-sync, rolling counters, social frames, data.
// Requested but excluded by the license screening (skips.mjs: they load Google
// Fonts at run time, and tiktok/instagram also ship avatar.jpg): beat-freeze-cut,
// tiktok-follow, instagram-follow, x-post. x-follow-card and beat-timeline stand in
// for them. All batch 2 sources use only the core GSAP runtime from a CDN (no GSAP
// plugins, no vendored GSAP build), which the port re-implements and never loads.
export const HF_BATCH_2 = [
  ['beat-accent', 'component', 'hf-beat-accent'],
  ['beat-pulse-background', 'component', 'hf-beat-pulse-background'],
  ['beat-timeline', 'component', 'hf-beat-timeline'],
  ['number-wheel', 'component', 'hf-number-wheel'],
  ['slot-machine-roll', 'component', 'hf-slot-machine-roll'],
  ['mk-usage-arc', 'component', 'hf-mk-usage-arc'],
  ['social-proof-card', 'component', 'hf-social-proof-card'],
  ['testimonial-card', 'component', 'hf-testimonial-card'],
  ['x-follow-card', 'component', 'hf-x-follow-card'],
  ['bar-chart-race', 'block', 'hf-bar-chart-race'],
  ['before-after-wipe', 'component', 'hf-before-after-wipe'],
  ['comparison-split', 'component', 'hf-comparison-split'],
];

// License-eligible (not in HF_LICENSE_SKIPS), creator-relevant, 2D: start batch 3 here.
export const HF_NEXT_CANDIDATES = [
  'lt-accent-underline', 'lt-bold-block', 'lt-dark-card', 'lt-side-rule', 'lt-stack-bars',
  'yt-prism-title', 'yt-logo-intro', 'yt-lcd-background', 'yt-circle-pointer',
  'thread-message-stack', 'mk-background', 'mk-specs-list',
  'week-in-merges', 'animated-bar-chart', 'decline-chart',
  'rgb-glitch-text', 'tracking-in', 'inline-highlight', 'text-shimmer', 'kinetic-type-swap',
  'ticker-takeover', 'vignette', 'grain-overlay', 'grain-field',
];

const TEMPLATES = [
  ...LOWER_THIRDS, ...BROADCAST, ...TITLES, ...TEXT_EFFECTS, ...EMPHASIS,
  ...CTA_SOCIAL, ...COUNTERS, ...CHARTS, ...HUD_BACKGROUNDS,
  ...BEAT_SYNC, ...ROLLING_COUNTERS, ...SOCIAL_CARDS, ...COMPARE_DATA,
];

const MODIFIED_NOTE = 'modified: re-implemented as a Remotion React template (GSAP timeline rewritten as frame-driven interpolate/Easing; variables exposed as props with Arabic labels; RTL-aware text; catalog fonts instead of upstream fonts)';

function sourceOf(item, type) {
  return {
    project: HYPERFRAMES_SOURCE.project,
    item,
    type,
    path: `registry/${type}s/${item}/`,
    repository: HYPERFRAMES_SOURCE.repository,
    commit: HYPERFRAMES_SOURCE.commit,
    license: HYPERFRAMES_SOURCE.license,
    modified: MODIFIED_NOTE,
  };
}

/** Pack items for one selection list; fails loudly on drift between list, sources and skip notes. */
export function hyperframesPackItems(batch) {
  const skipped = new Set(HF_LICENSE_SKIPS.map(([type, name]) => `${type}/${name}`));
  return batch.map(([item, type, id]) => {
    if (skipped.has(`${type}/${item}`)) throw new Error(`HyperFrames ${type}/${item} is excluded by the license screening`);
    const matches = TEMPLATES.filter((tpl) => tpl.hf === item);
    if (matches.length !== 1) throw new Error(`HyperFrames ${item}: expected exactly one template, found ${matches.length}`);
    const { hf, hfType, ...tpl } = matches[0];
    if (hfType !== type || tpl.id !== id) throw new Error(`HyperFrames ${hf}: selection says ${type}/${id}, template says ${hfType}/${tpl.id}`);
    return {
      type: 'mg-template',
      id: tpl.id,
      name: tpl.name,
      desc: tpl.desc,
      category: tpl.category,
      width: tpl.width,
      height: tpl.height,
      durationInFrames: tpl.durationInFrames,
      props: tpl.props,
      propSchema: tpl.propSchema,
      code: tpl.code,
      source: sourceOf(item, type),
    };
  });
}

export const HYPERFRAMES_PACK_1 = {
  format: 'openchatcut-plugin@1',
  id: 'hyperframes-pack-1',
  name: 'مكتبة HyperFrames — الجزء الأول',
  version: '1.0.0',
  author: 'Arabic Studio · HyperFrames (HeyGen)',
  description: 'أشرطة تعريف، عناوين حركية، تمييز نصوص، دعوات للإجراء، عدادات ورسوم بيانية وخلفيات من مكتبة HyperFrames مُعاد بناؤها لمحرر OpenChatCut مع دعم العربية — HyperFrames Library Part 1 (Apache-2.0)',
  items: hyperframesPackItems(HF_BATCH_1),
};

export const HYPERFRAMES_PACK_2 = {
  format: 'openchatcut-plugin@1',
  id: 'hyperframes-pack-2',
  name: 'مكتبة HyperFrames — الجزء التاني',
  version: '1.0.0',
  author: 'Arabic Studio · HyperFrames (HeyGen)',
  description: 'مؤثرات على الإيقاع، عدّادات بعجلات وبكرات، كروت تابعنا وآراء العملاء، سباق أعمدة ومقارنات قبل وبعد — عربي أولاً بخط القاهرة واتجاه من اليمين — HyperFrames Library Part 2 (Apache-2.0)',
  items: hyperframesPackItems(HF_BATCH_2),
};

export const HYPERFRAMES_PACKS = [HYPERFRAMES_PACK_1, HYPERFRAMES_PACK_2];

/** LICENSES.md section: attribution, statement of changes, per-template provenance. */
export function hyperframesLicenseSection(packs = HYPERFRAMES_PACKS) {
  const ids = packs.map((pack) => `\`${pack.id}\``).join(' and ');
  const rows = packs.flatMap((pack) => pack.items.map((it) => `| \`${it.id}\` | \`${it.source.item}\` | ${it.source.type} | \`${it.source.path}\` | \`${pack.id}\` |`)).join('\n');
  return `## HyperFrames (${ids}, and \`mg-camcorder-hud\` in \`motion-pack\`)

The templates in ${ids} are derivative works of the open-source
[HyperFrames](${HYPERFRAMES_SOURCE.repository}) motion catalog
(\`registry/blocks\` and \`registry/components\`, commit \`${HYPERFRAMES_SOURCE.commit}\`).

- ${HYPERFRAMES_SOURCE.copyright}
- Licensed under the Apache License, Version 2.0. The full license text is in
  [\`${HYPERFRAMES_SOURCE.licenseFile}\`](${HYPERFRAMES_SOURCE.licenseFile}) next to this file.
- HyperFrames ships no NOTICE file at this commit, so there is no NOTICE text to carry over.
- Each pack item records its upstream item, type, path, commit, license and a
  \`modified\` note in its \`source\` field.

**Statement of changes (Apache-2.0 §4(b)).** These files were modified by Arabic
Studio for OpenChatCut. Each HyperFrames HTML/CSS composition was re-implemented
from scratch as a sandboxed, frame-driven Remotion React template: GSAP timelines
were rewritten as \`interpolate\`/\`Easing\` math on \`useCurrentFrame()\`, and exits
are anchored to the clip end. Composition variables (and the editable texts and
colours of variable-less blocks) became \`props\`/\`propSchema\` with Arabic labels.
Text layout is RTL-aware for Arabic: direction and side mirroring, no letter
spacing or uppercasing, and whole-word or whole-string motion where per-letter
motion would break letter joining. Upstream fonts were replaced by fonts the
editor already provides. A few presentation defaults differ and are noted in the
generator sources (for example, dark schemes for light-on-light blocks). No
HyperFrames source files, GSAP builds, fonts, images or other assets are
redistributed.

\`hyperframes-pack-2\` (batch 2) is Arabic-first: Egyptian Arabic default texts
(handles stay Latin), font stacks led by the bundled Cairo, layouts that mirror
for right-to-left text, and an optional Arabic-Indic numeral style for counters.
Its beat-synced templates take beat times as props (\`beats\`, else a \`bpm\` grid)
instead of upstream's fixed cue times, and \`beat-accent\` re-fires on every beat.
Upstream \`slot-machine-roll\` rolls one reel per character; Arabic words roll as
whole words so letters stay joined. Upstream \`x-follow-card\` has fixed text; its
port exposes the texts as props and adds a follow pill. Every upstream source in
both packs uses only the core GSAP runtime loaded from a CDN (no GSAP plugins and
no vendored GSAP build); the port neither copies nor loads GSAP.

The built-in \`mg-camcorder-hud\` (\`motion-pack\`, \`scripts/extensions/data-motion.mjs\`)
is substantially derived from HyperFrames \`registry/blocks/camcorder-hud\`. It
uses the same four-corner layout (blinking REC dot, battery, date, frame-driven
counter) and is distributed under the same Apache-2.0 terms with this
attribution. Its changes: it was re-implemented as a Remotion React template with
added viewfinder brackets, a crosshair, a quality badge and a battery-percent
prop.

Catalog items that vendor or load third-party code, fonts, media or CDN
libraries, or that are tagged as ports of or inspired by other projects, were
excluded. The per-item reasons are recorded in
\`scripts/extensions/hyperframes/skips.mjs\`.

| Template ID | HyperFrames item | Type | Upstream path | Pack |
| :--- | :--- | :--- | :--- | :--- |
${rows}
`;
}
