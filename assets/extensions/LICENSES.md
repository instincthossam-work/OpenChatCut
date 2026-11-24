# OpenChatCut Extension Library Licenses

This directory contains creative extension packs (transitions, effects, color looks, zoom animations, motion-graphics templates) for OpenChatCut.

## Pack Licensing Summary

| Pack ID | Name | Type | Items | License |
| :--- | :--- | :--- | :--- | :--- |
| `transitions-pack-1` | انتقالات سينمائية - الجزء الأول | transition | 61 | Permissive (MIT / BSD) via gl-transitions |
| `transitions-pack-2` | انتقالات سينمائية - الجزء الثاني | transition | 61 | Permissive (MIT / BSD) via gl-transitions |
| `effects-pack` | مؤثرات بصرية إبداعية | fx | 42 | MIT (Original Work) |
| `luts-pack` | فلاتر وتدرجات لونية | lut | 30 | MIT (Original Work) |
| `zooms-pack` | حركات التكبير والانقضاض | zoom | 20 | MIT (Original Work) |
| `motion-pack` | عناوين ونصوص متحركة | mg-template | 6 | MIT (Original Work), except `mg-camcorder-hud`: Apache-2.0 (derived from HyperFrames) |
| `hyperframes-pack-1` | مكتبة HyperFrames — الجزء الأول | mg-template | 24 | Apache-2.0 (HyperFrames by HeyGen, modified) |
| `hyperframes-pack-2` | مكتبة HyperFrames — الجزء التاني | mg-template | 12 | Apache-2.0 (HyperFrames by HeyGen, modified) |

---

## Original Works Statement

The following packs and all their shader code, procedural mathematical formulas, and animation envelopes are original works written from scratch for the OpenChatCut video editor by Arabic Studio:
- **Effects Pack** (`effects-pack`): 42 original single-input WebGL2 fragment shaders.
- **Color Looks Pack** (`luts-pack`): 30 original procedural color grading formulas.
- **Zoom/Motion Pack** (`zooms-pack`): 20 original keyframe envelopes and motion curves.
- **Motion Graphics Pack** (`motion-pack`): 5 original Remotion animated titles and overlays (`mg-camcorder-hud` is a HyperFrames derivative; see the HyperFrames section).

These works contain NO copied code from GPL, AGPL, CC-NC, or unknown proprietary assets (CapCut, Adobe, etc.). They are licensed under the permissive MIT License.

---

## Fonts

Arabic text in `motion-pack`, `hyperframes-pack-1` and `hyperframes-pack-2` prefers **Cairo**, which is bundled with the
editor rather than with these packs: `assets/fonts/cairo/` — Copyright 2009 The Cairo Project Authors
(<https://github.com/Gue3bara/Cairo>), licensed under the SIL Open Font License 1.1, from
[google/fonts](https://github.com/google/fonts/tree/main/ofl/cairo). The full notice is in
`assets/fonts/cairo/Cairo-License.txt` and the font is listed in `assets/fonts/LICENSES.md`.
The packs reference the font by family name only and redistribute no font files.

---

## Upstream Transitions (gl-transitions)

Transitions included in `transitions-pack-1` and `transitions-pack-2` are converted from the open-source [gl-transitions](https://github.com/gl-transitions/gl-transitions) project.
Every included transition is under a verified permissive open-source license (MIT, BSD-2-Clause, or BSD-3-Clause).

- Copyright (c) 2017-present gl-transitions contributors (MIT; the per-transition author is in the attribution table below).
- BSD-licensed entries keep their own copyright line and full license text verbatim in the
  header comment of their `frag` shader: `tr-inverted-page-curl` (BSD 3 Clause, Hewlett-Packard), `tr-stereo-viewer` (BSD 2 Clause, Ted Schundler).

### Provenance of the vendored source

- Source file: `scripts/extensions/vendor/gl-transitions.json` (125 entries, sha256 `87aa8256e386efe5cf1509302dafb349e8fb4086d47bd27044ca19d81b685a00`).
- Upstream: https://github.com/gl-transitions/gl-transitions — the file has the shape of the project's generated `gl-transitions.json` collection.
- Upstream commit / release: unknown — vendored on 2026-10-29.
- Most recent upstream `updatedAt` recorded in the file: 2026-10-10.

### Skipped Upstream Transitions

The following upstream entries were skipped because they require external texture samplers not supported by dual-input transitions:
- **cannabisleaf**: Excluded: imagery unsuitable for target markets
- **displacement**: Requires external textures (displacementMap)
- **luma**: Requires external textures (luma)

No transitions were skipped due to non-permissive licenses (all 125 upstream entries use permissive licenses).

### Included Transitions Attribution Table

| Item ID | Original Name | Arabic Name | Author | License |
| :--- | :--- | :--- | :--- | :--- |
| `tr-advanced-mosaic` | AdvancedMosaic | موزاييك متقدم | Sergey Kosarevsky | MIT |
| `tr-block-dissolve` | BlockDissolve | تلاشي المربعات | nwoeanhinnogaehr | MIT |
| `tr-book-flip` | BookFlip | تقليب صفحات الكتاب | hong | MIT |
| `tr-bounce` | Bounce | ارتداد ديناميكي | Adrian Purser | MIT |
| `tr-bow-tie-horizontal` | BowTieHorizontal | ربطة عنق أفقية | huynx | MIT |
| `tr-bow-tie-vertical` | BowTieVertical | ربطة عنق رأسية | huynx | MIT |
| `tr-bow-tie-with-parameter` | BowTieWithParameter | ربطة عنق متغيرة | KMojek | MIT |
| `tr-box` | Box | صندوق ثلاثي الأبعاد | lql | MIT |
| `tr-butterfly-wave-scrawler` | ButterflyWaveScrawler | أمواج الفراشة المتموجة | mandubian | MIT |
| `tr-circle-crop` | CircleCrop | اقتطاع دائري | fkuteken | MIT |
| `tr-colour-distance` | ColourDistance | تباعد لوني ذكي | P-Seebauer | MIT |
| `tr-crazy-parametric-fun` | CrazyParametricFun | تموجات بارامترية | mandubian | MIT |
| `tr-cross-zoom` | CrossZoom | تقريب متقاطع سينمائي | rectalogic | MIT |
| `tr-defocus-blur` | DefocusBlur | عزل بؤري سينمائي | Sergey Kosarevsky | MIT |
| `tr-directional` | Directional | انزلاق اتجاهي | Gaëtan Renaudeau | MIT |
| `tr-directional-scaled` | DirectionalScaled | انزلاق متدرج الحجم | Thibaut Foussard | MIT |
| `tr-doom-screen-transition` | DoomScreenTransition | ذوبان ألعاب كلاسيكية | Zeh Fernando | MIT |
| `tr-dreamy` | Dreamy | انتقال حالم ساحر | mikolalysenko | MIT |
| `tr-dreamy-zoom` | DreamyZoom | زووم حالم دوار | Zeh Fernando | MIT |
| `tr-drop-zone-flicker` | Drop_Zone_Flicker | وميض منطقة الإسقاط | bread | MIT |
| `tr-edge-transition` | EdgeTransition | انتقال الحواف المضيئة | Woohyun Kim | MIT |
| `tr-film-burn` | FilmBurn | احتراق شريط الفيلم | Anastasia Dunbar | MIT |
| `tr-fold` | Fold | طي الورق الهندسي | nwoeanhinnogaehr | MIT |
| `tr-glitch-displace` | GlitchDisplace | تشويش رقمي إزاحي | Matt DesLauriers | MIT |
| `tr-glitch-memories` | GlitchMemories | تشويش الذكريات الرقمية | Gunnar Roth | MIT |
| `tr-grid-flip` | GridFlip | انقلاب الشبكة المتقطعة | TimDonselaar | MIT |
| `tr-hsvfade` | HSVfade | تلاشي طيفي ناعم | nwoeanhinnogaehr | MIT |
| `tr-horizontal-close` | HorizontalClose | إغلاق أفقي مزدوج | martiniti | MIT |
| `tr-horizontal-open` | HorizontalOpen | انفتاح أفقي من المركز | martiniti | MIT |
| `tr-inverted-page-curl` | InvertedPageCurl | طي الورقة المعكوس | Hewlett-Packard | BSD 3 Clause |
| `tr-left-right` | LeftRight | انزلاق جانبي متصل | zhmy | MIT |
| `tr-linear-blur` | LinearBlur | تمويه خطي حركي | gre | MIT |
| `tr-mosaic` | Mosaic | فسيفساء رقمية متدرجة | Xaychru | MIT |
| `tr-overexposure` | Overexposure | إضاءة مفرطة خاطفة | Ben Zhang | MIT |
| `tr-polka-dots-curtain` | PolkaDotsCurtain | ستارة نقاط البولكا | bobylito | MIT |
| `tr-puzzle-right` | PuzzleRight | قطع أحجية متتابعة | JustKirillS | MIT |
| `tr-radial` | Radial | مسح شعاعي دائري | Xaychru | MIT |
| `tr-rectangle` | Rectangle | إطار مستطيل متسع | martiniti | MIT |
| `tr-rectangle-crop` | RectangleCrop | اقتطاع مستطيل حاد | martiniti | MIT |
| `tr-revolve-left` | Revolve_Left | دوران محوري يساري | bread | MIT |
| `tr-rolls` | Rolls | لفائف شريطية دوارة | Mark Craig | MIT |
| `tr-rotate-scale-vanish` | RotateScaleVanish | دوران وتصغير متلاشي | Mark Craig | MIT |
| `tr-simple-flip` | SimpleFlip | انقلاب كارد سريع | nwoeanhinnogaehr | MIT |
| `tr-simple-zoom` | SimpleZoom | تقريب مركزي بسيط | 0gust1 | MIT |
| `tr-simple-zoom-out` | SimpleZoomOut | تراجع مركزي بسيط | Tianshuo | MIT |
| `tr-slides` | Slides | شرائح عرض متحركة | Mark Craig | MIT |
| `tr-star-wipe` | StarWipe | مسح النجمة البراقة | Ben Lucas | MIT |
| `tr-static-fade` | StaticFade | تلاشي الثلج التلفزيوني | Ben Lucas | MIT |
| `tr-stereo-viewer` | StereoViewer | منظار التجسيم المجسم | Ted Schundler | BSD 2 Clause |
| `tr-strip-datamosh-glitch` | StripDatamoshGlitch | تشويش داتاموش شريطي | bread | MIT |
| `tr-swirl` | Swirl | دوامة بصرية ملتفة | Sergey Kosarevsky | MIT |
| `tr-tvstatic` | TVStatic | إشارة تلفاز مشوشة | Brandon Anzaldi | MIT |
| `tr-tiles-wave` | TilesWave | موجة البلاطات الدوارة | numb3r23 | MIT |
| `tr-top-bottom` | TopBottom | انزلاق رأسي من الأعلى | zhmy | MIT |
| `tr-vertical-close` | VerticalClose | إغلاق رأسي من الطرفين | martiniti | MIT |
| `tr-vertical-open` | VerticalOpen | انفتاح رأسي من المنتصف | martiniti | MIT |
| `tr-water-drop` | WaterDrop | تموجات قطرة الماء | Paweł Płóciennik | MIT |
| `tr-zoom-in-circles` | ZoomInCircles | دوائر تكبير متداخلة | dycm8009 | MIT |
| `tr-zoom-left-wipe` | ZoomLeftWipe | مسح وتكبير جانبي لليسار | Handk | MIT |
| `tr-zoom-rigth-wipe` | ZoomRigthWipe | مسح وتكبير جانبي لليمين | Handk | MIT |
| `tr-angular` | angular | مسح زاوي مروحي | Fernando Kuteken | MIT |
| `tr-burn` | burn | احتراق ورقي حار | gre | MIT |
| `tr-burn0` | burn0 | تآكل رمادي كربوني | liubailin2020@gmail.com | MIT |
| `tr-chessboard` | chessboard | رقعة الشطرنج التبادلية | lql | MIT |
| `tr-circle` | circle | دائرة ناعمة متوسعة | Fernando Kuteken | MIT |
| `tr-circleopen` | circleopen | انفتاح العدسة المستديرة | gre | MIT |
| `tr-colorphase` | colorphase | تدرج فصول الألوان | gre | MIT |
| `tr-coord-from-in` | coord-from-in | إحداثيات متداخلة ناعمة | haiyoucuv | MIT |
| `tr-crosshatch` | crosshatch | تظليل الخطوط المتقاطعة | pthrasher | MIT |
| `tr-crosswarp` | crosswarp | التواء مشوه متقاطع | Eke Péter <peterekepeter@gmail.com> | MIT |
| `tr-cube` | cube | مكعب دوار ثلاثي الأبعاد | gre | MIT |
| `tr-directional-easing` | directional-easing | انزلاق اتجاهي انسيابي | Max Plotnikov | MIT |
| `tr-directionalwarp` | directionalwarp | التواء اتجاهي حركي | pschroen | MIT |
| `tr-directionalwipe` | directionalwipe | مسح اتجاهي بزاوية حادة | gre | MIT |
| `tr-dissolve` | dissolve | تلاشي حبيبي تذويبي | hjm1fb | MIT |
| `tr-doorway` | doorway | انفتاح البوابة الملكية | gre | MIT |
| `tr-fade` | fade | تلاشي ناعم متقاطع | gre | MIT |
| `tr-fadecolor` | fadecolor | تلاشي لوني عبر الأسود | gre | MIT |
| `tr-fadegrayscale` | fadegrayscale | تلاشي عبر الرمادي | gre | MIT |
| `tr-flyeye` | flyeye | عين الذبابة المنشورية | gre | MIT |
| `tr-fragment` | fragment | شظايا زجاجية متناثرة | lbl | MIT |
| `tr-heart` | heart | قلب رومانسي متسع | gre | MIT |
| `tr-hexagonalize` | hexagonalize | خلايا النحل السداسية | Fernando Kuteken | MIT |
| `tr-kaleidoscope` | kaleidoscope | كاليدوسكوب عاكس ساحر | nwoeanhinnogaehr | MIT |
| `tr-luminance-melt` | luminance_melt | ذوبان الإضاءة السائلة | 0gust1 | MIT |
| `tr-morph` | morph | تشكيل حيوي متداخل | paniq | MIT |
| `tr-mosaic-transition` | mosaic_transition | مربعات الموزاييك الملونة | YueDev | MIT |
| `tr-multiply-blend` | multiply_blend | دمج طبقي متضاعف | Fernando Kuteken | MIT |
| `tr-old-tv-lost-signal` | old_tv_lost_signal | انقطاع إشارة التلفاز | mernking (gitlab.com/Godswork) | MIT |
| `tr-parametric-glitch` | parametric_glitch | خلل بارامتري مقسم | Yoni Maltsman @friendlyspinach | MIT |
| `tr-perlin` | perlin | ضوضاء بيرلن السحابية | Rich Harris | MIT |
| `tr-pinwheel` | pinwheel | دولاب الهواء الدوار | Mr Speaker | MIT |
| `tr-pixelize` | pixelize | بكسلة الألعاب القديمة | gre | MIT |
| `tr-polar-function` | polar_function | بتلات قطبية هندسية | Fernando Kuteken | MIT |
| `tr-power-kaleido` | powerKaleido | كاليدوسكوب خارق متحرك | Boundless | MIT |
| `tr-random-noisex` | randomNoisex | ضوضاء رقمية مبعثرة | towrabbit | MIT |
| `tr-randomsquares` | randomsquares | مربعات عشوائية متباينة | gre | MIT |
| `tr-ripple` | ripple | تموج مائي انسيابي | gre | MIT |
| `tr-rotate-transition` | rotateTransition | دوران اللقطة المحوري | haiyoucuv | MIT |
| `tr-rotate-scale-fade` | rotate_scale_fade | دوران مع تصغير وتلاشي | Fernando Kuteken | MIT |
| `tr-scale-in` | scale-in | انبثاق وتكبير من العمق | haiyoucuv | MIT |
| `tr-split-slide-in-horizontal` | splitSlideInHorizontal | انزلاق جانبي متقاطع | OllyOllyOlly | MIT |
| `tr-split-slide-in-out-horizontal` | splitSlideInOutHorizontal | انزلاق أفقي تبادلي | OllyOllyOlly | MIT |
| `tr-split-slide-in-out-vertical` | splitSlideInOutVertical | انزلاق رأسي تبادلي | OllyOllyOlly | MIT |
| `tr-split-slide-in-vertical` | splitSlideInVertical | انزلاق رأسي متقاطع | OllyOllyOlly | MIT |
| `tr-split-slide-out-horizontal` | splitSlideOutHorizontal | افتراق أفقي للمشهد | OllyOllyOlly | MIT |
| `tr-split-slide-out-vertical` | splitSlideOutVertical | افتراق رأسي للمشهد | OllyOllyOlly | MIT |
| `tr-squareswire` | squareswire | مربعات سلكية متحركة | gre | MIT |
| `tr-squeeze` | squeeze | ضغط جانبي مرن | gre | MIT |
| `tr-static-wipe` | static_wipe | مسح ضوضائي كهربائي | Ben Lucas | MIT |
| `tr-swap` | swap | تبادل اللوحات ثلاثي الأبعاد | gre | MIT |
| `tr-tangent-motion-blur` | tangentMotionBlur | تمويه حركي مماسي | chenkai | MIT |
| `tr-undulating-burn-out` | undulatingBurnOut | تموج حراري مشع | pthrasher | MIT |
| `tr-wind` | wind | عاصفة رياح أفقية | gre | MIT |
| `tr-windowblinds` | windowblinds | ستائر النوافذ العصرية | Fabien Benetou | MIT |
| `tr-windowslice` | windowslice | شرائح زجاجية مقطوعة | gre | MIT |
| `tr-wipe-down` | wipeDown | مسح مستقيم للأسفل | Jake Nelson | MIT |
| `tr-wipe-left` | wipeLeft | مسح مستقيم لليسار | Jake Nelson | MIT |
| `tr-wipe-right` | wipeRight | مسح مستقيم لليمين | Jake Nelson | MIT |
| `tr-wipe-up` | wipeUp | مسح مستقيم للأعلى | Jake Nelson | MIT |
| `tr-x-axis-translation` | x_axis_translation | إزاحة أفقية ممتدة | lizhongjian | MIT |
| `tr-zoom-in-out` | zoomInOut | زووم داخلي وخارجي مركب | OllyOllyOlly | MIT |

---

## HyperFrames (`hyperframes-pack-1` and `hyperframes-pack-2`, and `mg-camcorder-hud` in `motion-pack`)

The templates in `hyperframes-pack-1` and `hyperframes-pack-2` are derivative works of the open-source
[HyperFrames](https://github.com/heygen-com/hyperframes) motion catalog
(`registry/blocks` and `registry/components`, commit `1428f87`).

- Copyright 2026 HeyGen, Inc.
- Licensed under the Apache License, Version 2.0. The full license text is in
  [`LICENSE-Apache-2.0-HyperFrames.txt`](LICENSE-Apache-2.0-HyperFrames.txt) next to this file.
- HyperFrames ships no NOTICE file at this commit, so there is no NOTICE text to carry over.
- Each pack item records its upstream item, type, path, commit, license and a
  `modified` note in its `source` field.

**Statement of changes (Apache-2.0 §4(b)).** These files were modified by Arabic
Studio for OpenChatCut. Each HyperFrames HTML/CSS composition was re-implemented
from scratch as a sandboxed, frame-driven Remotion React template: GSAP timelines
were rewritten as `interpolate`/`Easing` math on `useCurrentFrame()`, and exits
are anchored to the clip end. Composition variables (and the editable texts and
colours of variable-less blocks) became `props`/`propSchema` with Arabic labels.
Text layout is RTL-aware for Arabic: direction and side mirroring, no letter
spacing or uppercasing, and whole-word or whole-string motion where per-letter
motion would break letter joining. Upstream fonts were replaced by fonts the
editor already provides. A few presentation defaults differ and are noted in the
generator sources (for example, dark schemes for light-on-light blocks). No
HyperFrames source files, GSAP builds, fonts, images or other assets are
redistributed.

`hyperframes-pack-2` (batch 2) is Arabic-first: Egyptian Arabic default texts
(handles stay Latin), font stacks led by the bundled Cairo, layouts that mirror
for right-to-left text, and an optional Arabic-Indic numeral style for counters.
Its beat-synced templates take beat times as props (`beats`, else a `bpm` grid)
instead of upstream's fixed cue times, and `beat-accent` re-fires on every beat.
Upstream `slot-machine-roll` rolls one reel per character; Arabic words roll as
whole words so letters stay joined. Upstream `x-follow-card` has fixed text; its
port exposes the texts as props and adds a follow pill. Every upstream source in
both packs uses only the core GSAP runtime loaded from a CDN (no GSAP plugins and
no vendored GSAP build); the port neither copies nor loads GSAP.

The built-in `mg-camcorder-hud` (`motion-pack`, `scripts/extensions/data-motion.mjs`)
is substantially derived from HyperFrames `registry/blocks/camcorder-hud`. It
uses the same four-corner layout (blinking REC dot, battery, date, frame-driven
counter) and is distributed under the same Apache-2.0 terms with this
attribution. Its changes: it was re-implemented as a Remotion React template with
added viewfinder brackets, a crosshair, a quality badge and a battery-percent
prop.

Catalog items that vendor or load third-party code, fonts, media or CDN
libraries, or that are tagged as ports of or inspired by other projects, were
excluded. The per-item reasons are recorded in
`scripts/extensions/hyperframes/skips.mjs`.

| Template ID | HyperFrames item | Type | Upstream path | Pack |
| :--- | :--- | :--- | :--- | :--- |
| `hf-lt-kicker-name` | `lt-kicker-name` | block | `registry/blocks/lt-kicker-name/` | `hyperframes-pack-1` |
| `hf-lt-clean-bar` | `lt-clean-bar` | block | `registry/blocks/lt-clean-bar/` | `hyperframes-pack-1` |
| `hf-lt-soft-pill` | `lt-soft-pill` | block | `registry/blocks/lt-soft-pill/` | `hyperframes-pack-1` |
| `hf-lt-mask-reveal` | `lt-mask-reveal` | block | `registry/blocks/lt-mask-reveal/` | `hyperframes-pack-1` |
| `hf-lt-color-block` | `lt-color-block` | block | `registry/blocks/lt-color-block/` | `hyperframes-pack-1` |
| `hf-lt-neon-border` | `lt-neon-border` | block | `registry/blocks/lt-neon-border/` | `hyperframes-pack-1` |
| `hf-news-ticker` | `news-ticker` | block | `registry/blocks/news-ticker/` | `hyperframes-pack-1` |
| `hf-headline-slam` | `headline-slam` | component | `registry/components/headline-slam/` | `hyperframes-pack-1` |
| `hf-per-word-rise` | `per-word-rise` | component | `registry/components/per-word-rise/` | `hyperframes-pack-1` |
| `hf-titlecard-lockup` | `titlecard-lockup` | component | `registry/components/titlecard-lockup/` | `hyperframes-pack-1` |
| `hf-typewriter` | `typewriter` | component | `registry/components/typewriter/` | `hyperframes-pack-1` |
| `hf-scramble-reveal` | `scramble-reveal` | component | `registry/components/scramble-reveal/` | `hyperframes-pack-1` |
| `hf-split-flap-board` | `split-flap-board` | block | `registry/blocks/split-flap-board/` | `hyperframes-pack-1` |
| `hf-marker-highlight` | `marker-highlight` | component | `registry/components/marker-highlight/` | `hyperframes-pack-1` |
| `hf-mk-callout-highlight` | `mk-callout-highlight` | block | `registry/blocks/mk-callout-highlight/` | `hyperframes-pack-1` |
| `hf-cta-close` | `cta-close` | component | `registry/components/cta-close/` | `hyperframes-pack-1` |
| `hf-yt-comment-card` | `yt-comment-card` | block | `registry/blocks/yt-comment-card/` | `hyperframes-pack-1` |
| `hf-count-up` | `count-up` | component | `registry/components/count-up/` | `hyperframes-pack-1` |
| `hf-star-rating-fill` | `star-rating-fill` | component | `registry/components/star-rating-fill/` | `hyperframes-pack-1` |
| `hf-conic-progress-ring` | `conic-progress-ring` | component | `registry/components/conic-progress-ring/` | `hyperframes-pack-1` |
| `hf-mk-line-graph` | `mk-line-graph` | block | `registry/blocks/mk-line-graph/` | `hyperframes-pack-1` |
| `hf-mk-progress-stat` | `mk-progress-stat` | block | `registry/blocks/mk-progress-stat/` | `hyperframes-pack-1` |
| `hf-telemetry-hud` | `telemetry-hud` | component | `registry/components/telemetry-hud/` | `hyperframes-pack-1` |
| `hf-aurora-drift` | `aurora-drift` | component | `registry/components/aurora-drift/` | `hyperframes-pack-1` |
| `hf-beat-accent` | `beat-accent` | component | `registry/components/beat-accent/` | `hyperframes-pack-2` |
| `hf-beat-pulse-background` | `beat-pulse-background` | component | `registry/components/beat-pulse-background/` | `hyperframes-pack-2` |
| `hf-beat-timeline` | `beat-timeline` | component | `registry/components/beat-timeline/` | `hyperframes-pack-2` |
| `hf-number-wheel` | `number-wheel` | component | `registry/components/number-wheel/` | `hyperframes-pack-2` |
| `hf-slot-machine-roll` | `slot-machine-roll` | component | `registry/components/slot-machine-roll/` | `hyperframes-pack-2` |
| `hf-mk-usage-arc` | `mk-usage-arc` | component | `registry/components/mk-usage-arc/` | `hyperframes-pack-2` |
| `hf-social-proof-card` | `social-proof-card` | component | `registry/components/social-proof-card/` | `hyperframes-pack-2` |
| `hf-testimonial-card` | `testimonial-card` | component | `registry/components/testimonial-card/` | `hyperframes-pack-2` |
| `hf-x-follow-card` | `x-follow-card` | component | `registry/components/x-follow-card/` | `hyperframes-pack-2` |
| `hf-bar-chart-race` | `bar-chart-race` | block | `registry/blocks/bar-chart-race/` | `hyperframes-pack-2` |
| `hf-before-after-wipe` | `before-after-wipe` | component | `registry/components/before-after-wipe/` | `hyperframes-pack-2` |
| `hf-comparison-split` | `comparison-split` | component | `registry/components/comparison-split/` | `hyperframes-pack-2` |

---

## MIT License

Copyright holders of the MIT-licensed content in this directory:

- Copyright (c) Arabic Studio — the original works listed in the Original Works Statement.
- Copyright (c) 2017-present gl-transitions contributors — the MIT-licensed gl-transitions entries (per-transition authors in the attribution table).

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
