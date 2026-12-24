# Competitive benchmark and architecture acceptance plan

Date: 2026-12-24. Source baseline: [2f15297](https://github.com/instincthossam-work/OpenChatCut/tree/2f15297d37066541a4961b9651fd4d2a82ac1783). Coordination: [Issue #1](https://github.com/instincthossam-work/OpenChatCut/issues/1). This is a documentation-only proposal, not a release claim. Competitor facts below come from their own public documentation; we have not run the competitor products or compared rendering performance.

## Decision

Prioritize a reliable, editable Arabic-first local video workflow over a long list of provider buttons. The closest product benchmark is ChatCut, not a one-shot video generator: it already combines agent editing, timeline control, and local MCP access. The differentiator to demonstrate is the complete local workflow with transparent costs, retained editability, and correct Arabic output.

## Competitive matrix

| Product | Documented strengths | Implication for OpenChatCut | Source |
| --- | --- | --- | --- |
| ChatCut | Agent-driven changes on editable tracks, transcript edits, captions, MCP desktop tools, media generation; paid services use credits. | Benchmark an inspectable real edit, undo, reopen, local MP4 and user-controlled provider access. MCP alone is not a differentiator. | [Product facts](https://chatcut.io/docs/product-facts), [Agent plugin](https://chatcut.io/docs/agent-plugin) |
| CapCut | Script-to-video followed by editable scenes, multi-track editing, automatic captions and AI tools. | Benchmark speed from script to draft, then precise corrections; do not claim equivalent generative video merely from local image motion. | [Script to video](https://www.capcut.com/tools/script-to-video-maker), [Desktop editor](https://www.capcut.com/tools/desktop-ai-power) |
| Descript | Transcript-centered editing, automatic captions, co-editor, clip repurposing and speech cleanup. | Verify deleting a transcript word actually changes timing and export; later benchmark Arabic speech and subtitle accuracy using consented samples. | [Video editing](https://www.descript.com/video-editing), [Captions](https://www.descript.com/captions) |
| Kdenlive | Open-source nonlinear editor, proxy workflow, nested timelines, subtitles including ASS, speech-to-text options. | Benchmark responsiveness, source relinking, editable captions and predictable export on modest machines. | [Features](https://kdenlive.org/en/), [Subtitles](https://docs.kdenlive.org/en/effects_and_filters/subtitles.html), [Proxy settings](https://docs.kdenlive.org/en/project_and_asset_management/project_settings/proxy_settings.html) |
| Shotcut | Open-source local cross-platform editor, native multiformat timelines, filters, subtitle burn-in and export. | Use a small uniform file fixture to test editing, encoding and file recovery. | [Features](https://www.shotcut.org/features/), [Source](https://github.com/mltframework/shotcut) |
| OpenShot | Open-source cross-platform editing, layers, animation/keyframes and export profiles. | Benchmark easy first-use timeline import, transitions and clear export UI rather than replacing the current engine. | [Manual introduction](https://www.openshot.org/files/user-guide/introduction.html) |

License notes: the repository [package.json](https://github.com/instincthossam-work/OpenChatCut/blob/2f15297d37066541a4961b9651fd4d2a82ac1783/package.json) identifies AGPL-3.0-or-later. Kdenlive documents GPL, Shotcut's repository identifies GPLv3, and OpenShot's manual identifies GPL-3.0-or-later; [libopenshot](https://www.openshot.org/libopenshot/) separately documents LGPL/commercial licensing. Treat these as design references, not a blanket permission to copy or combine code. Review license compatibility and third-party asset permissions before adding dependencies. No proprietary source import or service access bypass is proposed.

## Architecture baseline and boundaries

The existing [README](https://github.com/instincthossam-work/OpenChatCut/blob/2f15297d37066541a4961b9651fd4d2a82ac1783/README.md) describes a TypeScript/React/Electron, Remotion and MCP local-first editor. Preserve the actual project document and command history as the editable source of truth, and make generated media just another asset in that project. A flattened motion clip is useful but does not prove its internal captions remain editable after rendering.

| Boundary | Existing evidence | Acceptance or proposed change |
| --- | --- | --- |
| Workspace → editor commands → project | [Editor controller](https://github.com/instincthossam-work/OpenChatCut/blob/2f15297d37066541a4961b9651fd4d2a82ac1783/src/editor/useEditorController.tsx), [core-path test](https://github.com/instincthossam-work/OpenChatCut/blob/2f15297d37066541a4961b9651fd4d2a82ac1783/server/core-path-e2e.verify.ts) | One visible split/removal, save/reopen, check same media and edits, then export through the production submission path. |
| Export materialization → renderer | [export-submission.ts](https://github.com/instincthossam-work/OpenChatCut/blob/2f15297d37066541a4961b9651fd4d2a82ac1783/server/plugins/export-submission.ts) | On cancellation, timeout or denied destination, no misleading success or orphan partial output. Keep failures and retries inspectable. |
| Arabic UI → caption render | [StudioPanel](https://github.com/instincthossam-work/OpenChatCut/blob/2f15297d37066541a4961b9651fd4d2a82ac1783/src/components/StudioPanel.tsx), [motion-video.ts](https://github.com/instincthossam-work/OpenChatCut/blob/2f15297d37066541a4961b9651fd4d2a82ac1783/server/plugins/motion-video.ts) | Confirm joined Arabic glyphs, mixed digits and Latin order, font discovery on clean Windows, caption timing and absence of clipped labels. Static checks and bright-pixel tests alone do not demonstrate readability. |
| Provider catalog → execution | [studio-catalog](https://github.com/instincthossam-work/OpenChatCut/blob/2f15297d37066541a4961b9651fd4d2a82ac1783/shared/studio-catalog.ts) | Paid providers remain opt-in. Render meaningful availability, explicit provider and cost status; a signed-in account or catalog entry alone does not prove permitted generation. No unofficial access or billing bypass. |
| Agent → filesystem/API | #18 is under review; keep the documented security boundary and approval semantics. | User-approved files only; never silently expand local filesystem access. Negative tests for malformed paths and unauthorized calls. |

## Gap priorities (relative effort, not an estimate of delivery days)

| Priority | Gap / reason | Effort | Acceptance |
| --- | --- | --- | --- |
| P0 | Current integrated release proof rather than isolated green files | Small coordination + medium test effort | Exact candidate SHA, complete checks where available, Windows visual workflow, actual MP4 and project reopen. |
| P0 | Register local motion-video test in the common gate | Small | Add the already defined verify:motion-video alias to verify:server-extra (existing #10 solution); preserve all other scripts. Test must actually run on the combined candidate. |
| P0 | Arabic caption rendering across Windows environments | Medium | Three static portrait cards, Arabic mixed text, readable glyphs, correct order and crossfade timing; check output, not merely a successful command. |
| P0 | Integrate existing RTL and security work without overwriting | Medium | #10/#16 overlapping files reconciled; #18 security tests retained; verify actual merged tree. |
| P1 | Editable script/scenes and transcript workflow | Medium | Reopen and change scene text/duration without regeneration where intended; transcript timing and reversible edit demonstrated on a consented fixture. Distinguish baked output. |
| P1 | Local provider usability and cost transparency | Medium | Working available route or honest disabled state; local motion route with no provider spend, no misleading credit or login promises. |
| P2 | More models, templates, long-video automation, further advanced editing | Large | Only after P0 evidence; compare against a measured baseline rather than feature counting. |

## Candidate integration memo

At the review, PR #10 and #16 touched 45 common files (GitHub file lists at 14:09 Cairo); #18 overlapped with each in package.json only. These are file intersections, not proof of conflicting lines. Main also received direct localization changes, so compare file diffs against the latest head, preserve already-fixed content and avoid merging duplicates. Coordinate responsibilities through Issue #1.

The executed [PR #18 Verify log](https://github.com/instincthossam-work/OpenChatCut/actions/runs/51553110102/job/159329712888) recorded a core-path-e2e pass, then failed the coverage gate on the unregistered motion-video test. Three separate Windows workflows succeeded on that candidate. Later runs had no job steps; this is different from a code-test failure. A locally tested combined candidate is evidence, not a green GitHub check.

### First demonstration (zero provider cost)

1. Use three synthetic portrait cards, each with a distinguishable visual identifier and a short original caption such as “الخطوة ٣ في OpenChatCut؟”. Import all cards, select their order, use 4 seconds per scene, no audio.
2. With the current 0.5-second crossfade semantics a 3-scene sequence should be 11 seconds (12 minus two 0.5-second overlaps); target 720 × 1280. Confirm visual order at 1, 5 and 9 seconds, transition around 3.5–4 and 7–7.5 seconds, and correctly joined Arabic letters and bidi digits.
3. Add or edit an actual timeline item, undo and redo; save, reopen and verify the same timeline. Export MP4 through the UI and inspect duration, codec, geometry and representative frames. Record Windows version, SHA, exact commands and output paths; no real accounts or assets.
4. Check one rejected invalid scene duration/total and one export cancellation. A rejected operation must not appear as a finished asset; the prior project stays usable.

This is a plan, not a test result. No runtime tests run as part of this documentation PR. After evidence is available, record it and update the matrix rather than listing unverified features as complete.
