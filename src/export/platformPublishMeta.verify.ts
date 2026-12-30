import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PLATFORM_PUBLISH_META_KEY,
  PUBLISH_DESCRIPTION_MAX,
  PUBLISH_HASHTAGS_MAX,
  PUBLISH_TITLE_MAX,
  loadPlatformPublishMeta,
  normalizePlatformPublishMeta,
  normalizePublishHashtags,
  savePlatformPublishMeta,
  type PlatformPublishMetaStorage,
} from './platformPublishMeta';
import { platformPublishPack } from './platformPublishPack';

const canvas = { width: 1080, height: 1920, durationSeconds: 42.6 };
const empty = { title: '', description: '', hashtags: '' };

// Normalize: non-string / missing / non-object input falls back to empty.
assert.deepEqual(normalizePlatformPublishMeta(undefined), empty);
assert.deepEqual(normalizePlatformPublishMeta(null), empty);
assert.deepEqual(normalizePlatformPublishMeta('nope'), empty);
assert.deepEqual(normalizePlatformPublishMeta({ title: 42, description: {}, hashtags: [] }), empty);
assert.deepEqual(
  normalizePlatformPublishMeta({ title: '  عنوان  ' }),
  { title: 'عنوان', description: '', hashtags: '' },
  'title trimmed, missing fields empty',
);

// Caps: title 200, description 2000, hashtags 500 (whole tags only).
assert.equal(normalizePlatformPublishMeta({ title: 'a'.repeat(300) }).title.length, PUBLISH_TITLE_MAX);
assert.equal(
  normalizePlatformPublishMeta({ description: 'b'.repeat(3000) }).description.length,
  PUBLISH_DESCRIPTION_MAX,
);
const manyTags = normalizePublishHashtags(
  Array.from({ length: 200 }, (_, i) => `tag${i}`).join(' '),
);
assert.ok(manyTags.length <= PUBLISH_HASHTAGS_MAX, 'hashtags capped at 500');
assert.ok(manyTags.split(' ').every((tag) => /^#tag\d+$/.test(tag)), 'no tag cut mid-way');

// Control characters stripped; description keeps its newlines (CRLF too),
// title loses them.
assert.equal(normalizePlatformPublishMeta({ title: 'a\u0007b\u001Fc\nd' }).title, 'abcd');
assert.equal(
  normalizePlatformPublishMeta({ description: 'سطر\u0000أول\r\nسطر ثانٍ\tتمام' }).description,
  'سطرأول\nسطر ثانٍتمام',
  'description keeps newline, strips other controls',
);

// Hashtags: leading # ensured, split on whitespace/commas, dedupe
// case-insensitive keeping first spelling, empty stays empty.
assert.equal(normalizePublishHashtags('AI #فيديو, shorts'), '#AI #فيديو #shorts');
assert.equal(normalizePublishHashtags('#AI ai #Ai'), '#AI', 'dedupe case-insensitive');
assert.equal(normalizePublishHashtags('##double #'), '#double', 'extra # collapsed, bare # dropped');
assert.equal(normalizePublishHashtags(''), '');
assert.equal(normalizePublishHashtags('   ,  '), '');
assert.equal(normalizePublishHashtags(undefined), '');

// Load/save roundtrip through fake storage under the versioned key.
const store = new Map<string, string>();
const fake: PlatformPublishMetaStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => { store.set(key, value); },
};
assert.deepEqual(loadPlatformPublishMeta(fake), empty, 'missing key loads empty');
const saved = savePlatformPublishMeta(
  { title: ' عنواني ', description: 'وصف\nمتعدد', hashtags: 'ai #AI فيديو' }, fake,
);
assert.deepEqual(saved, { title: 'عنواني', description: 'وصف\nمتعدد', hashtags: '#ai #فيديو' },
  'save returns the normalized meta');
assert.ok(store.has(PLATFORM_PUBLISH_META_KEY), 'stored under cc.publishMeta.v1');
assert.deepEqual(loadPlatformPublishMeta(fake), saved, 'roundtrip');

// Corrupt / hostile storage falls back to empty, never throws.
for (const corrupt of ['{not json', '"just a string"', '42', '{"title":123}']) {
  store.set(PLATFORM_PUBLISH_META_KEY, corrupt);
  assert.deepEqual(loadPlatformPublishMeta(fake), empty, `corrupt ${corrupt} loads empty`);
}
const throwing: PlatformPublishMetaStorage = {
  getItem: () => { throw new Error('blocked'); },
  setItem: () => { throw new Error('blocked'); },
};
assert.deepEqual(loadPlatformPublishMeta(throwing), empty, 'throwing storage loads empty');
assert.deepEqual(savePlatformPublishMeta({ title: 'x' }, throwing),
  { title: 'x', description: '', hashtags: '' }, 'throwing storage still returns normalized');

// Pack with filled meta: title/description replace placeholders (multiline
// description preserved), user hashtags land with the platform tag first.
const filled = platformPublishPack('my-short', 'youtube-shorts', 'h264', canvas, {
  title: 'عنوان الفيديو',
  description: 'سطر أول\nسطر ثانٍ',
  hashtags: 'ai فيديو',
});
assert.ok(filled.content.includes('العنوان:\nعنوان الفيديو\n'), 'filled title in pack');
assert.ok(filled.content.includes('الوصف:\nسطر أول\nسطر ثانٍ\n'), 'multiline description preserved');
assert.ok(filled.content.includes('الهاشتاجات:\n#Shorts #ai #فيديو\n'),
  'platform tag prepended to user hashtags');
for (const placeholder of ['[اكتب العنوان هنا]', '[اكتب الوصف هنا]', '[أضف هاشتاجاتك هنا]']) {
  assert.ok(!filled.content.includes(placeholder), `no ${placeholder} when filled`);
}

// Platform tag already among user hashtags (any case) is not duplicated.
const ownTag = platformPublishPack('my-short', 'youtube-shorts', 'h264', canvas, {
  hashtags: '#shorts #ai',
});
assert.ok(ownTag.content.includes('الهاشتاجات:\n#shorts #ai\n'), 'platform tag not duplicated');
assert.equal(ownTag.content.toLowerCase().split('#shorts').length - 1, 1, 'exactly one #Shorts');

// Partial meta: filled field lands, empty fields keep placeholders; a
// platform without a factual tag just lists the user hashtags.
const partial = platformPublishPack('my-short', 'youtube', 'h264', canvas, { title: 'بس عنوان' });
assert.ok(partial.content.includes('العنوان:\nبس عنوان\n'));
assert.ok(partial.content.includes('[اكتب الوصف هنا]'), 'empty description keeps placeholder');
assert.ok(partial.content.includes('الهاشتاجات:\n[أضف هاشتاجاتك هنا]\n'),
  'no user hashtags keeps current behavior');
const genericTags = platformPublishPack('my-short', 'generic', 'h264', canvas, { hashtags: 'ai' });
assert.ok(genericTags.content.includes('الهاشتاجات:\n#ai\n'), 'generic lists user hashtags only');

// Without meta the pack is byte-identical to the placeholder template,
// and empty meta changes nothing either.
const bare = platformPublishPack('my-short', 'tiktok', 'h264', canvas);
assert.equal(platformPublishPack('my-short', 'tiktok', 'h264', canvas, undefined).content, bare.content);
assert.equal(platformPublishPack('my-short', 'tiktok', 'h264', canvas, null).content, bare.content);
assert.equal(platformPublishPack('my-short', 'tiktok', 'h264', canvas, empty).content, bare.content);
assert.equal(
  platformPublishPack('my-short', 'tiktok', 'h264', canvas, { title: '  ', hashtags: ' ,' }).content,
  bare.content,
  'whitespace-only meta is still the placeholder pack',
);

// Wiring guard: the video tab seeds the three fields from storage, saves
// on every change, feeds current values into the pack, disables while
// busy, and labels everything through t().
const tabs = readFileSync(new URL('./ExportDialogTabs.tsx', import.meta.url), 'utf8');
for (const token of [
  'useState<PlatformPublishMeta>(\n    () => loadPlatformPublishMeta(),',
  'savePlatformPublishMeta(next)',
  'platformPublishPack(base, presetId, video.codec, canvas, publishMeta)',
  "t('发布标题')",
  "t('发布描述')",
  "t('发布标签')",
  "placeholder={t('输入发布标题（可选）')}",
  "placeholder={t('输入发布描述（可选）')}",
  "placeholder={t('输入标签，如 #AI #视频（可选）')}",
  'rows={3}',
  'maxLength={PUBLISH_TITLE_MAX}',
  'maxLength={PUBLISH_DESCRIPTION_MAX}',
  'maxLength={PUBLISH_HASHTAGS_MAX}',
]) {
  assert.ok(tabs.includes(token), `ExportDialogTabs wires ${token}`);
}
assert.equal(tabs.split('disabled={busy}').length - 1 >= 3, true,
  'meta fields disabled while busy');
assert.ok(
  tabs.indexOf("t('发布标题')") < tabs.indexOf("t('下载发布包')"),
  'meta fields sit above the publish-pack button',
);

console.log('platformPublishMeta.verify OK (normalize caps/controls, hashtags #/dedupe, storage roundtrip/corrupt fallback, filled pack, placeholder pack unchanged)');
