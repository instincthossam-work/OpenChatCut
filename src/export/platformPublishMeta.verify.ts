import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PLATFORM_PUBLISH_META_KEY,
  PLATFORM_PUBLISH_META_V2_KEY,
  PUBLISH_META_MAX_PROJECTS,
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

// Caps: title 200, description 5000 (YouTube's ceiling), hashtags 500
// (whole tags only).
assert.equal(PUBLISH_DESCRIPTION_MAX, 5000, 'description cap matches YouTube');
assert.equal(normalizePlatformPublishMeta({ title: 'a'.repeat(300) }).title.length, PUBLISH_TITLE_MAX);
assert.equal(
  normalizePlatformPublishMeta({ description: 'b'.repeat(6000) }).description.length,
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
assert.deepEqual(loadPlatformPublishMeta(undefined, fake), empty, 'missing key loads empty');
const saved = savePlatformPublishMeta(
  { title: ' عنواني ', description: 'وصف\nمتعدد', hashtags: 'ai #AI فيديو' }, undefined, fake,
);
assert.deepEqual(saved, { title: 'عنواني', description: 'وصف\nمتعدد', hashtags: '#ai #فيديو' },
  'save returns the normalized meta');
assert.ok(store.has(PLATFORM_PUBLISH_META_KEY), 'stored under cc.publishMeta.v1');
assert.deepEqual(loadPlatformPublishMeta(undefined, fake), saved, 'roundtrip');

// Corrupt / hostile storage falls back to empty, never throws.
for (const corrupt of ['{not json', '"just a string"', '42', '{"title":123}']) {
  store.set(PLATFORM_PUBLISH_META_KEY, corrupt);
  assert.deepEqual(loadPlatformPublishMeta(undefined, fake), empty, `corrupt ${corrupt} loads empty`);
}
const throwing: PlatformPublishMetaStorage = {
  getItem: () => { throw new Error('blocked'); },
  setItem: () => { throw new Error('blocked'); },
};
assert.deepEqual(loadPlatformPublishMeta(undefined, throwing), empty, 'throwing storage loads empty');
assert.deepEqual(loadPlatformPublishMeta('proj-a', throwing), empty, 'throwing storage loads empty per project');
assert.deepEqual(savePlatformPublishMeta({ title: 'x' }, undefined, throwing),
  { title: 'x', description: '', hashtags: '' }, 'throwing storage still returns normalized');

// Per-project storage (v2 map): two projects keep independent meta,
// saving one preserves the other, and the legacy v1 key is untouched
// when there was nothing to migrate.
const perStore = new Map<string, string>();
const perFake: PlatformPublishMetaStorage = {
  getItem: (key) => perStore.get(key) ?? null,
  setItem: (key, value) => { perStore.set(key, value); },
  removeItem: (key) => { perStore.delete(key); },
};
assert.deepEqual(loadPlatformPublishMeta('proj-a', perFake), empty, 'unknown project loads empty');
savePlatformPublishMeta({ title: 'مشروع أ', hashtags: 'a' }, 'proj-a', perFake);
savePlatformPublishMeta({ title: 'مشروع ب', description: 'وصف ب' }, 'proj-b', perFake);
assert.ok(perStore.has(PLATFORM_PUBLISH_META_V2_KEY), 'stored under cc.publishMeta.v2');
assert.equal(loadPlatformPublishMeta('proj-a', perFake).title, 'مشروع أ');
assert.equal(loadPlatformPublishMeta('proj-b', perFake).title, 'مشروع ب');
savePlatformPublishMeta({ title: 'أ جديد' }, 'proj-a', perFake);
assert.equal(loadPlatformPublishMeta('proj-a', perFake).title, 'أ جديد', 'own entry updated');
assert.equal(loadPlatformPublishMeta('proj-b', perFake).description, 'وصف ب',
  'other project preserved on save');
assert.deepEqual(loadPlatformPublishMeta('proj-c', perFake), empty,
  'third project does not inherit either');
assert.deepEqual(loadPlatformPublishMeta(undefined, perFake), empty,
  'no projectId still reads legacy v1 only');
assert.deepEqual(loadPlatformPublishMeta('   ', perFake), empty,
  'whitespace projectId falls back to legacy');
// Stored entries carry an updatedAt stamp for pruning.
const v2Parsed = JSON.parse(perStore.get(PLATFORM_PUBLISH_META_V2_KEY) as string);
assert.equal(typeof v2Parsed['proj-a'].updatedAt, 'number', 'entry stamped with updatedAt');

// Migration claim: with only legacy v1 present, the first project opened
// inherits the shared meta; its first save writes v2 and removes v1, so
// a second project opened afterwards starts empty instead of leaking.
const migStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_KEY, JSON.stringify({ title: 'قديم مشترك', hashtags: 'old' })],
]);
const migFake: PlatformPublishMetaStorage = {
  getItem: (key) => migStore.get(key) ?? null,
  setItem: (key, value) => { migStore.set(key, value); },
  removeItem: (key) => { migStore.delete(key); },
};
assert.equal(loadPlatformPublishMeta('first', migFake).title, 'قديم مشترك',
  'first project inherits legacy meta');
assert.ok(migStore.has(PLATFORM_PUBLISH_META_KEY), 'load alone does not consume v1');
savePlatformPublishMeta({ title: 'قديم مشترك', hashtags: 'old' }, 'first', migFake);
assert.ok(!migStore.has(PLATFORM_PUBLISH_META_KEY), 'v1 removed after first per-project save');
assert.equal(loadPlatformPublishMeta('first', migFake).title, 'قديم مشترك', 'now owned by first');
assert.deepEqual(loadPlatformPublishMeta('second', migFake), empty,
  'legacy meta cannot leak into a second project');
// A storage without removeItem still saves per-project (v1 just lingers).
const noRemove: PlatformPublishMetaStorage = {
  getItem: migFake.getItem,
  setItem: migFake.setItem,
};
savePlatformPublishMeta({ title: 'بدون حذف' }, 'third', noRemove);
assert.equal(loadPlatformPublishMeta('third', noRemove).title, 'بدون حذف',
  'save works without removeItem');

// Corrupt v2 falls back (to legacy v1 when present, else empty), and a
// save over corrupt v2 rewrites a clean map; corrupt entries inside an
// otherwise valid map are dropped while good ones survive normalized.
for (const corrupt of ['{not json', '"just a string"', '42', '[1,2]', 'null']) {
  perStore.set(PLATFORM_PUBLISH_META_V2_KEY, corrupt);
  assert.deepEqual(loadPlatformPublishMeta('proj-a', perFake), empty,
    `corrupt v2 ${corrupt} loads empty`);
}
perStore.set(PLATFORM_PUBLISH_META_V2_KEY, '{not json');
perStore.set(PLATFORM_PUBLISH_META_KEY, JSON.stringify({ title: 'احتياطي' }));
assert.equal(loadPlatformPublishMeta('proj-a', perFake).title, 'احتياطي',
  'corrupt v2 still falls back to legacy v1');
savePlatformPublishMeta({ title: 'نظيف' }, 'proj-a', perFake);
assert.equal(loadPlatformPublishMeta('proj-a', perFake).title, 'نظيف', 'save rewrites corrupt v2');
assert.ok(!perStore.has(PLATFORM_PUBLISH_META_KEY), 'v1 removed after rewrite');
perStore.set(PLATFORM_PUBLISH_META_V2_KEY, JSON.stringify({
  good: { title: '  سليم  ', updatedAt: 5 },
  bad: 'nope',
  alsoBad: 42,
  noStamp: { title: 'بدون ختم' },
}));
assert.equal(loadPlatformPublishMeta('good', perFake).title, 'سليم', 'kept entry normalized');
assert.deepEqual(loadPlatformPublishMeta('bad', perFake), empty, 'corrupt entry loads empty');
savePlatformPublishMeta({ title: 'جديد' }, 'fresh', perFake);
const cleaned = JSON.parse(perStore.get(PLATFORM_PUBLISH_META_V2_KEY) as string);
assert.deepEqual(Object.keys(cleaned).sort(), ['fresh', 'good', 'noStamp'],
  'corrupt entries dropped on save, good ones kept');

// Prune: seeding more than the cap with old stamps, one more save keeps
// exactly PUBLISH_META_MAX_PROJECTS, newest kept, oldest dropped.
assert.equal(PUBLISH_META_MAX_PROJECTS, 50);
const pruneStore = new Map<string, string>();
const seeded: Record<string, unknown> = {};
for (let i = 0; i < 55; i += 1) {
  seeded[`old-${i}`] = { title: `old ${i}`, updatedAt: 1000 + i };
}
pruneStore.set(PLATFORM_PUBLISH_META_V2_KEY, JSON.stringify(seeded));
const pruneFake: PlatformPublishMetaStorage = {
  getItem: (key) => pruneStore.get(key) ?? null,
  setItem: (key, value) => { pruneStore.set(key, value); },
  removeItem: (key) => { pruneStore.delete(key); },
};
savePlatformPublishMeta({ title: 'الأحدث' }, 'brand-new', pruneFake);
const pruned = JSON.parse(pruneStore.get(PLATFORM_PUBLISH_META_V2_KEY) as string);
assert.equal(Object.keys(pruned).length, PUBLISH_META_MAX_PROJECTS, 'pruned to the cap');
assert.equal(pruned['brand-new'].title, 'الأحدث', 'just-saved project kept');
assert.ok(pruned['old-54'], 'newest seeded entry kept');
assert.ok(!pruned['old-0'] && !pruned['old-5'], 'oldest seeded entries dropped');
assert.equal(loadPlatformPublishMeta('old-0', pruneFake).title, '', 'pruned project loads empty');

// Hostile project ids roundtrip as ordinary keys and never pollute
// Object.prototype, whether they arrive as the projectId or inside
// stored JSON.
const hostileStore = new Map<string, string>();
const hostileFake: PlatformPublishMetaStorage = {
  getItem: (key) => hostileStore.get(key) ?? null,
  setItem: (key, value) => { hostileStore.set(key, value); },
  removeItem: (key) => { hostileStore.delete(key); },
};
savePlatformPublishMeta({ title: 'proto' }, '__proto__', hostileFake);
savePlatformPublishMeta({ title: 'ctor' }, 'constructor', hostileFake);
assert.equal(loadPlatformPublishMeta('__proto__', hostileFake).title, 'proto',
  '__proto__ project roundtrips');
assert.equal(loadPlatformPublishMeta('constructor', hostileFake).title, 'ctor',
  'constructor project roundtrips');
assert.equal(({} as Record<string, unknown>).polluted, undefined, 'no prototype pollution');
assert.equal(({} as Record<string, unknown>).title, undefined, 'meta did not land on prototype');
hostileStore.set(PLATFORM_PUBLISH_META_V2_KEY,
  '{"__proto__":{"title":"stored","updatedAt":1},"x":{"title":"y","updatedAt":2}}');
assert.equal(loadPlatformPublishMeta('__proto__', hostileFake).title, 'stored',
  'stored __proto__ entry loads as data');
savePlatformPublishMeta({ title: 'z' }, 'x', hostileFake);
assert.equal(({} as Record<string, unknown>).polluted, undefined,
  'rewriting a map with __proto__ key stays clean');
assert.equal(loadPlatformPublishMeta('__proto__', hostileFake).title, 'stored',
  '__proto__ entry preserved across another save');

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
  'useState<PlatformPublishMeta>(\n    () => loadPlatformPublishMeta(projectId),',
  'savePlatformPublishMeta(next, projectId)',
  'projectId: string;',
  'projectId={projectId}',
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

// Threading guard: projectId flows ExportDialog -> ExportDialogMain ->
// ExportTabContent so the video tab keys publish meta by project.
const dialog = readFileSync(new URL('./ExportDialog.tsx', import.meta.url), 'utf8');
assert.ok(dialog.includes('projectId={projectId}'),
  'ExportDialog passes projectId to ExportDialogMain');
const dialogMain = readFileSync(new URL('./ExportDialogMain.tsx', import.meta.url), 'utf8');
assert.ok(dialogMain.includes('projectId: string'), 'ExportDialogMain declares projectId');
assert.ok(dialogMain.includes('projectId={projectId}'),
  'ExportDialogMain passes projectId to ExportTabContent');

console.log('platformPublishMeta.verify OK (normalize caps/controls, hashtags #/dedupe, legacy + per-project storage, v1 migration claim, corrupt fallback, prune to 50, hostile project ids, filled pack, placeholder pack unchanged)');
