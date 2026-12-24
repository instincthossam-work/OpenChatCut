# RTL / Arabic UI audit

Living record of the Arabic-direction work on OpenChatCut. Everything below was
measured with the scripts named next to it; nothing here is a visual claim.

## The rule everything follows

Time is not a language. The document mirrors to `dir="rtl"` for Arabic, but the
timeline, its ruler, its timecodes and its clip badges stay `direction: ltr`, and
so do machine-readable values (time tokens, code, numbers in inputs). An editor
that runs its playhead right-to-left would be unusable.

## Guards (run these)

| command | what it proves |
| --- | --- |
| `node scripts/rtl-inline-audit.verify.mjs` | no physical `left`/`right` inside positioned inline styles, and no physical `text-align`, outside the LTR timeline subtree |
| `tsx src/i18n/dict/ar/rtlChrome.verify.ts` | the `[dir="rtl"]` block mirrors the 18 chrome surfaces, 3 machine tokens stay LTR, timeline internals are not mirrored |
| `tsx src/i18n/dict/ar/terminology.verify.ts` | no Arabic label covers two different English meanings |
| `tsx src/i18n/localeOrder.verify.ts` | one click from Arabic lands on English, never on Chinese |

## Done

- **Document direction.** `locale.ts` keeps `<html lang>` and `<html dir>` in step
  with the active locale; Arabic resolves from the system language on first run,
  and `main.tsx` awaits the Arabic dictionary before the first paint.
- **Inline anchors.** 22 physical `left`/`right` values inside positioned style
  objects across 14 components became `insetInlineStart` / `insetInlineEnd`.
  A stylesheet cannot override an inline style, so this was the only correct fix.
- **Text alignment.** 16 inline `textAlign: 'left'|'right'` and the stylesheet
  rules became `start` / `end`.
- **Chrome mirroring.** 18 surfaces — preview hover frame, window controls, skill
  and template card buttons, media menus, every asset-card badge, the transcript
  viewer panel, its popover, tooltip anchoring — mirror under `dir="rtl"`.
- **Machine tokens.** Caption cue times, the manual caption second fields and the
  asset duration badge stay LTR and isolated, so `00:12` cannot reorder next to
  Arabic words.
- **Language switch.** `ALL_LOCALES` is `['ar','en','zh','it','ru']`; the pill
  cycles one click at a time, so Arabic and English are adjacent.
- **Terminology.** Five Arabic labels that covered two English meanings each are
  now distinct.

## Remaining

- 19 physical `left`/`right` rules in `src/index.css` outside the timeline are
  covered by the `[dir="rtl"]` block. They can be consolidated into in-place
  logical properties and the block deleted — worth doing once one owner holds
  that file, because three open PRs currently touch it.
- Icon direction: the icon set has no horizontal arrows (`chevronDown` is the
  only chevron). `prev` / `next` / `undo` / `redo` are temporal and stay as they
  are, by the same rule as the timeline. Nothing to flip today.
- **Visual verification is outstanding.** Nobody has confirmed the interface in
  Arabic on a running build from this branch. That check needs a machine that can
  launch the app.
