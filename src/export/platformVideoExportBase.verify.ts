import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLATFORM_PRESETS } from './platformPresets';
import { platformVideoExportBase } from './platformSelection';

// Every preset suffixes the video export base with its own id, so exports
// for different platforms never overwrite or confuse each other.
for (const preset of PLATFORM_PRESETS) {
  assert.equal(
    platformVideoExportBase('my-short', preset.id),
    `my-short-${preset.id}`,
    `${preset.id} suffixes the video base`,
  );
}
assert.equal(platformVideoExportBase('my-short', 'tiktok'), 'my-short-tiktok');
assert.equal(
  platformVideoExportBase('my-short', 'youtube-shorts'),
  'my-short-youtube-shorts',
);

// Generic / custom / unknown selections keep today's base exactly —
// including a base that already ends in a known suffix (no silent rename
// when no platform is selected).
for (const selection of ['generic', 'custom', 'not-a-platform', '', undefined, null, 42]) {
  assert.equal(
    platformVideoExportBase('my-short', selection),
    'my-short',
    `${String(selection)} leaves the base unchanged`,
  );
  assert.equal(
    platformVideoExportBase('my-short-tiktok', selection),
    'my-short-tiktok',
    `${String(selection)} does not strip an existing suffix`,
  );
}

// Re-exporting for the same platform never stacks the suffix, and switching
// platforms replaces the old known suffix instead of appending after it.
assert.equal(platformVideoExportBase('my-short-tiktok', 'tiktok'), 'my-short-tiktok');
assert.equal(platformVideoExportBase('my-short-tiktok', 'youtube'), 'my-short-youtube');
assert.equal(
  platformVideoExportBase('my-short-youtube-shorts', 'youtube'),
  'my-short-youtube',
  'the longer youtube-shorts suffix strips whole',
);
assert.equal(
  platformVideoExportBase('my-short-youtube', 'youtube-shorts'),
  'my-short-youtube-shorts',
);
// An already-stacked name heals instead of growing another suffix.
assert.equal(
  platformVideoExportBase('my-short-tiktok-tiktok', 'tiktok'),
  'my-short-tiktok',
);
assert.equal(
  platformVideoExportBase('my-short-tiktok-youtube', 'facebook-feed'),
  'my-short-facebook-feed',
);

// WhatsApp Status suffixes, strips, and replaces like every preset.
assert.equal(
  platformVideoExportBase('my-short', 'whatsapp-status'), 'my-short-whatsapp-status',
);
assert.equal(
  platformVideoExportBase('my-short-whatsapp-status', 'whatsapp-status'),
  'my-short-whatsapp-status',
  're-exporting for WhatsApp Status never stacks',
);
assert.equal(
  platformVideoExportBase('my-short-whatsapp-status', 'tiktok'), 'my-short-tiktok',
  'switching away strips the whatsapp-status suffix whole',
);
assert.equal(
  platformVideoExportBase('my-short-tiktok', 'whatsapp-status'),
  'my-short-whatsapp-status',
  'switching to WhatsApp Status replaces the old suffix',
);
assert.equal(
  platformVideoExportBase('my-short-whatsapp-status-whatsapp-status', 'youtube'),
  'my-short-youtube',
  'an already-stacked whatsapp-status name heals',
);

// LinkedIn suffixes, strips, and replaces like every preset.
assert.equal(
  platformVideoExportBase('my-short', 'linkedin'), 'my-short-linkedin',
);
assert.equal(
  platformVideoExportBase('my-short-linkedin', 'linkedin'),
  'my-short-linkedin',
  're-exporting for LinkedIn never stacks',
);
assert.equal(
  platformVideoExportBase('my-short-linkedin', 'tiktok'), 'my-short-tiktok',
  'switching away strips the linkedin suffix whole',
);
assert.equal(
  platformVideoExportBase('my-short-tiktok', 'linkedin'),
  'my-short-linkedin',
  'switching to LinkedIn replaces the old suffix',
);
assert.equal(
  platformVideoExportBase('my-short-linkedin-linkedin', 'youtube'),
  'my-short-youtube',
  'an already-stacked linkedin name heals',
);

// Snapchat Spotlight suffixes, strips, and replaces like every preset
// (the two-word id must strip whole, never leave '-spotlight' behind).
assert.equal(
  platformVideoExportBase('my-short', 'snapchat-spotlight'), 'my-short-snapchat-spotlight',
);
assert.equal(
  platformVideoExportBase('my-short-snapchat-spotlight', 'snapchat-spotlight'),
  'my-short-snapchat-spotlight',
  're-exporting for Snapchat Spotlight never stacks',
);
assert.equal(
  platformVideoExportBase('my-short-snapchat-spotlight', 'tiktok'), 'my-short-tiktok',
  'switching away strips the snapchat-spotlight suffix whole',
);
assert.equal(
  platformVideoExportBase('my-short-tiktok', 'snapchat-spotlight'),
  'my-short-snapchat-spotlight',
  'switching to Snapchat Spotlight replaces the old suffix',
);
assert.equal(
  platformVideoExportBase('my-short-snapchat-spotlight-snapchat-spotlight', 'youtube'),
  'my-short-youtube',
  'an already-stacked snapchat-spotlight name heals',
);

// X (Twitter) suffixes, strips, and replaces like every preset
// (the two-word id must strip whole, never leave '-video' behind).
assert.equal(
  platformVideoExportBase('my-short', 'x-video'), 'my-short-x-video',
);
assert.equal(
  platformVideoExportBase('my-short-x-video', 'x-video'),
  'my-short-x-video',
  're-exporting for X (Twitter) never stacks',
);
assert.equal(
  platformVideoExportBase('my-short-x-video', 'tiktok'), 'my-short-tiktok',
  'switching away strips the x-video suffix whole',
);
assert.equal(
  platformVideoExportBase('my-short-tiktok', 'x-video'),
  'my-short-x-video',
  'switching to X (Twitter) replaces the old suffix',
);
assert.equal(
  platformVideoExportBase('my-short-x-video-x-video', 'youtube'),
  'my-short-youtube',
  'an already-stacked x-video name heals',
);

// Threads suffixes, strips, and replaces like every preset.
assert.equal(
  platformVideoExportBase('my-short', 'threads'), 'my-short-threads',
);
assert.equal(
  platformVideoExportBase('my-short-threads', 'threads'),
  'my-short-threads',
  're-exporting for Threads never stacks',
);
assert.equal(
  platformVideoExportBase('my-short-threads', 'tiktok'), 'my-short-tiktok',
  'switching away strips the threads suffix whole',
);
assert.equal(
  platformVideoExportBase('my-short-tiktok', 'threads'),
  'my-short-threads',
  'switching to Threads replaces the old suffix',
);
assert.equal(
  platformVideoExportBase('my-short-threads-threads', 'youtube'),
  'my-short-youtube',
  'an already-stacked threads name heals',
);

// Kwai suffixes, strips, and replaces like every preset.
assert.equal(
  platformVideoExportBase('my-short', 'kwai'), 'my-short-kwai',
);
assert.equal(
  platformVideoExportBase('my-short-kwai', 'kwai'),
  'my-short-kwai',
  're-exporting for Kwai never stacks',
);
assert.equal(
  platformVideoExportBase('my-short-kwai', 'tiktok'), 'my-short-tiktok',
  'switching away strips the kwai suffix whole',
);
assert.equal(
  platformVideoExportBase('my-short-tiktok', 'kwai'),
  'my-short-kwai',
  'switching to Kwai replaces the old suffix',
);
assert.equal(
  platformVideoExportBase('my-short-kwai-kwai', 'youtube'),
  'my-short-youtube',
  'an already-stacked kwai name heals',
);

// Pinterest suffixes, strips, and replaces like every preset.
assert.equal(
  platformVideoExportBase('my-short', 'pinterest'), 'my-short-pinterest',
);
assert.equal(
  platformVideoExportBase('my-short-pinterest', 'pinterest'),
  'my-short-pinterest',
  're-exporting for Pinterest never stacks',
);
assert.equal(
  platformVideoExportBase('my-short-pinterest', 'tiktok'), 'my-short-tiktok',
  'switching away strips the pinterest suffix whole',
);
assert.equal(
  platformVideoExportBase('my-short-tiktok', 'pinterest'),
  'my-short-pinterest',
  'switching to Pinterest replaces the old suffix',
);
assert.equal(
  platformVideoExportBase('my-short-pinterest-pinterest', 'youtube'),
  'my-short-youtube',
  'an already-stacked pinterest name heals',
);

// Telegram suffixes, strips, and replaces like every preset.
assert.equal(
  platformVideoExportBase('my-short', 'telegram'), 'my-short-telegram',
);
assert.equal(
  platformVideoExportBase('my-short-telegram', 'telegram'),
  'my-short-telegram',
  're-exporting for Telegram never stacks',
);
assert.equal(
  platformVideoExportBase('my-short-telegram', 'tiktok'), 'my-short-tiktok',
  'switching away strips the telegram suffix whole',
);
assert.equal(
  platformVideoExportBase('my-short-tiktok', 'telegram'),
  'my-short-telegram',
  'switching to Telegram replaces the old suffix',
);
assert.equal(
  platformVideoExportBase('my-short-telegram-telegram', 'youtube'),
  'my-short-youtube',
  'an already-stacked telegram name heals',
);

assert.equal(
  platformVideoExportBase('my-short', 'likee'), 'my-short-likee',
);
assert.equal(
  platformVideoExportBase('my-short-likee', 'likee'),
  'my-short-likee',
  're-exporting for Likee does not stack the suffix',
);
assert.equal(
  platformVideoExportBase('my-short-likee', 'tiktok'), 'my-short-tiktok',
  'switching away strips the likee suffix whole',
);
assert.equal(
  platformVideoExportBase('my-short-tiktok', 'likee'),
  'my-short-likee',
  'switching to Likee replaces the old suffix',
);
assert.equal(
  platformVideoExportBase('my-short-likee-likee', 'youtube'),
  'my-short-youtube',
  'an already-stacked likee name heals',
);

// Only known preset ids strip: arbitrary suffixes are part of the project
// name and survive, and matching is exact/case-sensitive (preset ids are
// lowercase, so a capitalised look-alike is a name, not our suffix).
assert.equal(platformVideoExportBase('my-short-final', 'tiktok'), 'my-short-final-tiktok');
assert.equal(platformVideoExportBase('my-short-v2', 'tiktok'), 'my-short-v2-tiktok');
assert.equal(platformVideoExportBase('my-TikTok', 'tiktok'), 'my-TikTok-tiktok');
assert.equal(platformVideoExportBase('my-short-TIKTOK', 'youtube'), 'my-short-TIKTOK-youtube');
// A base that is only a preset id has no '-<id>' suffix to strip.
assert.equal(platformVideoExportBase('tiktok', 'tiktok'), 'tiktok-tiktok');
// Unicode project names keep their stem intact.
assert.equal(platformVideoExportBase('فيديو-قصير', 'tiktok'), 'فيديو-قصير-tiktok');

// Wiring guard: the export dialog model must actually use the helper and
// follow selection changes live (subscribePlatformSelection), threading the
// suffixed base only for the video tab so audio/subtitles/xml/jianying/mg
// names stay exactly as before.
const model = readFileSync(new URL('./useExportDialogModel.ts', import.meta.url), 'utf8');
for (const token of [
  'platformVideoExportBase',
  'subscribePlatformSelection(setPlatformSelection)',
  "tab === 'video' ? platformVideoExportBase(base, platformSelection) : base",
  'base: exportBase',
  'outputName(exportBase,',
]) {
  assert.ok(model.includes(token), `useExportDialogModel wires ${token}`);
}
// The plain base still reaches the header / jianying draft name unchanged.
assert.ok(model.includes('mgItems, base, outputName: name'),
  'model.base stays the unsuffixed project base');

console.log(`platformVideoExportBase.verify OK (${PLATFORM_PRESETS.length} presets suffix, generic unchanged)`);
