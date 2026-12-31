import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PLATFORM_PUBLISH_META_KEY,
  PLATFORM_PUBLISH_META_V2_KEY,
  PLATFORM_PUBLISH_META_V3_KEY,
  PUBLISH_META_MAX_PROJECTS,
  PUBLISH_DESCRIPTION_MAX,
  PUBLISH_HASHTAGS_MAX,
  PUBLISH_PINNED_COMMENT_MAX,
  PUBLISH_TITLE_MAX,
  loadPlatformPublishMeta,
  normalizePlatformPublishMeta,
  normalizePublishHashtags,
  savePlatformPublishMeta,
  type PlatformPublishMetaStorage,
} from './platformPublishMeta';
import { platformPublishPack } from './platformPublishPack';

const canvas = { width: 1080, height: 1920, durationSeconds: 42.6 };
const empty = { title: '', description: '', hashtags: '', pinnedComment: '' };

// Normalize: non-string / missing / non-object input falls back to empty.
assert.deepEqual(normalizePlatformPublishMeta(undefined), empty);
assert.deepEqual(normalizePlatformPublishMeta(null), empty);
assert.deepEqual(normalizePlatformPublishMeta('nope'), empty);
assert.deepEqual(normalizePlatformPublishMeta({ title: 42, description: {}, hashtags: [], pinnedComment: 42 }), empty);
assert.deepEqual(
  normalizePlatformPublishMeta({ title: '  عنوان  ' }),
  { title: 'عنوان', description: '', hashtags: '', pinnedComment: '' },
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

// Pinned comment: newlines kept (CRLF unified) like the description,
// other controls stripped, trimmed, capped at 2000; hostile non-string
// and old-shape records without the field load as ''.
assert.equal(PUBLISH_PINNED_COMMENT_MAX, 2000, 'pinned comment cap');
assert.equal(
  normalizePlatformPublishMeta({ pinnedComment: 'سطر\u0000أول\r\nسطر ثانٍ\tتمام' }).pinnedComment,
  'سطرأول\nسطر ثانٍتمام',
  'pinned comment keeps newline, strips other controls',
);
assert.equal(
  normalizePlatformPublishMeta({ pinnedComment: '  تعليق  ' }).pinnedComment,
  'تعليق',
  'pinned comment trimmed',
);
assert.equal(
  normalizePlatformPublishMeta({ pinnedComment: 'c'.repeat(3000) }).pinnedComment.length,
  PUBLISH_PINNED_COMMENT_MAX,
  'pinned comment capped',
);
for (const hostile of [42, {}, [], null, true]) {
  assert.equal(
    normalizePlatformPublishMeta({ pinnedComment: hostile }).pinnedComment, '',
    'hostile pinned comment loads empty',
  );
}
assert.deepEqual(
  normalizePlatformPublishMeta({ title: 'قديم', description: 'وصف', hashtags: '#ai' }),
  { title: 'قديم', description: 'وصف', hashtags: '#ai', pinnedComment: '' },
  'old-shape meta without pinnedComment loads it empty',
);
// Old stored records (v1 shared, v2 per-project, v3 shared + variant)
// written before the field existed load pinnedComment as ''.
const oldShapeStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_KEY, JSON.stringify({ title: 'v1 قديم' })],
]);
const oldShapeFake: PlatformPublishMetaStorage = {
  getItem: (key) => oldShapeStore.get(key) ?? null,
  setItem: (key, value) => { oldShapeStore.set(key, value); },
  removeItem: (key) => { oldShapeStore.delete(key); },
};
assert.equal(loadPlatformPublishMeta(undefined, undefined, oldShapeFake).pinnedComment, '',
  'old v1 record pinned comment empty');
oldShapeStore.set(PLATFORM_PUBLISH_META_V2_KEY, JSON.stringify({
  'old-proj': { title: 'v2 قديم', updatedAt: 1 },
}));
assert.equal(loadPlatformPublishMeta('old-proj', undefined, oldShapeFake).pinnedComment, '',
  'old v2 record pinned comment empty');
oldShapeStore.set(PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify({
  'old-proj': {
    shared: { title: 'مشترك قديم' },
    platforms: { tiktok: { title: 'تيك قديم' } },
    updatedAt: 2,
  },
}));
assert.equal(loadPlatformPublishMeta('old-proj', undefined, oldShapeFake).pinnedComment, '',
  'old v3 shared pinned comment empty');
assert.equal(loadPlatformPublishMeta('old-proj', 'tiktok', oldShapeFake).pinnedComment, '',
  'old v3 variant pinned comment empty');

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
assert.deepEqual(loadPlatformPublishMeta(undefined, undefined, fake), empty, 'missing key loads empty');
const saved = savePlatformPublishMeta(
  { title: ' عنواني ', description: 'وصف\nمتعدد', hashtags: 'ai #AI فيديو', pinnedComment: ' ثبّت ده\nرابط ' },
  undefined, undefined, fake,
);
assert.deepEqual(saved, {
  title: 'عنواني', description: 'وصف\nمتعدد', hashtags: '#ai #فيديو', pinnedComment: 'ثبّت ده\nرابط',
},
  'save returns the normalized meta');
assert.ok(store.has(PLATFORM_PUBLISH_META_KEY), 'stored under cc.publishMeta.v1');
assert.deepEqual(loadPlatformPublishMeta(undefined, undefined, fake), saved, 'roundtrip');

// Corrupt / hostile storage falls back to empty, never throws.
for (const corrupt of ['{not json', '"just a string"', '42', '{"title":123}']) {
  store.set(PLATFORM_PUBLISH_META_KEY, corrupt);
  assert.deepEqual(loadPlatformPublishMeta(undefined, undefined, fake), empty, `corrupt ${corrupt} loads empty`);
}
const throwing: PlatformPublishMetaStorage = {
  getItem: () => { throw new Error('blocked'); },
  setItem: () => { throw new Error('blocked'); },
};
assert.deepEqual(loadPlatformPublishMeta(undefined, undefined, throwing), empty, 'throwing storage loads empty');
assert.deepEqual(loadPlatformPublishMeta('proj-a', undefined, throwing), empty, 'throwing storage loads empty per project');
assert.deepEqual(savePlatformPublishMeta({ title: 'x' }, undefined, undefined, throwing),
  { title: 'x', description: '', hashtags: '', pinnedComment: '' }, 'throwing storage still returns normalized');

// Per-project storage (v2 map): two projects keep independent meta,
// saving one preserves the other, and the legacy v1 key is untouched
// when there was nothing to migrate.
const perStore = new Map<string, string>();
const perFake: PlatformPublishMetaStorage = {
  getItem: (key) => perStore.get(key) ?? null,
  setItem: (key, value) => { perStore.set(key, value); },
  removeItem: (key) => { perStore.delete(key); },
};
assert.deepEqual(loadPlatformPublishMeta('proj-a', undefined, perFake), empty, 'unknown project loads empty');
savePlatformPublishMeta({ title: 'مشروع أ', hashtags: 'a' }, 'proj-a', undefined, perFake);
savePlatformPublishMeta({ title: 'مشروع ب', description: 'وصف ب' }, 'proj-b', undefined, perFake);
assert.ok(perStore.has(PLATFORM_PUBLISH_META_V3_KEY), 'stored under cc.publishMeta.v3');
assert.ok(!perStore.has(PLATFORM_PUBLISH_META_V2_KEY), 'no v2 key written');
assert.equal(loadPlatformPublishMeta('proj-a', undefined, perFake).title, 'مشروع أ');
assert.equal(loadPlatformPublishMeta('proj-b', undefined, perFake).title, 'مشروع ب');
savePlatformPublishMeta({ title: 'أ جديد' }, 'proj-a', undefined, perFake);
assert.equal(loadPlatformPublishMeta('proj-a', undefined, perFake).title, 'أ جديد', 'own entry updated');
assert.equal(loadPlatformPublishMeta('proj-b', undefined, perFake).description, 'وصف ب',
  'other project preserved on save');
assert.deepEqual(loadPlatformPublishMeta('proj-c', undefined, perFake), empty,
  'third project does not inherit either');
assert.deepEqual(loadPlatformPublishMeta(undefined, undefined, perFake), empty,
  'no projectId still reads legacy v1 only');
assert.deepEqual(loadPlatformPublishMeta('   ', undefined, perFake), empty,
  'whitespace projectId falls back to legacy');
// Stored entries carry an updatedAt stamp for pruning.
const v3Parsed = JSON.parse(perStore.get(PLATFORM_PUBLISH_META_V3_KEY) as string);
assert.equal(typeof v3Parsed['proj-a'].updatedAt, 'number', 'entry stamped with updatedAt');
assert.equal(v3Parsed['proj-a'].shared.title, 'أ جديد', 'shared slot holds the text');
assert.deepEqual(v3Parsed['proj-a'].platforms, {}, 'no variants yet');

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
assert.equal(loadPlatformPublishMeta('first', undefined, migFake).title, 'قديم مشترك',
  'first project inherits legacy meta');
assert.ok(migStore.has(PLATFORM_PUBLISH_META_KEY), 'load alone does not consume v1');
savePlatformPublishMeta({ title: 'قديم مشترك', hashtags: 'old' }, 'first', undefined, migFake);
assert.ok(!migStore.has(PLATFORM_PUBLISH_META_KEY), 'v1 removed after first per-project save');
assert.equal(loadPlatformPublishMeta('first', undefined, migFake).title, 'قديم مشترك', 'now owned by first');
assert.deepEqual(loadPlatformPublishMeta('second', undefined, migFake), empty,
  'legacy meta cannot leak into a second project');
// A storage without removeItem still saves per-project (v1 just lingers).
const noRemove: PlatformPublishMetaStorage = {
  getItem: migFake.getItem,
  setItem: migFake.setItem,
};
savePlatformPublishMeta({ title: 'بدون حذف' }, 'third', undefined, noRemove);
assert.equal(loadPlatformPublishMeta('third', undefined, noRemove).title, 'بدون حذف',
  'save works without removeItem');

// Corrupt v2 falls back (to legacy v1 when present, else empty), and a
// save over corrupt v2 rewrites a clean map; corrupt entries inside an
// otherwise valid map are dropped while good ones survive normalized.
perStore.delete(PLATFORM_PUBLISH_META_V3_KEY);
for (const corrupt of ['{not json', '"just a string"', '42', '[1,2]', 'null']) {
  perStore.set(PLATFORM_PUBLISH_META_V2_KEY, corrupt);
  assert.deepEqual(loadPlatformPublishMeta('proj-a', undefined, perFake), empty,
    `corrupt v2 ${corrupt} loads empty`);
}
perStore.set(PLATFORM_PUBLISH_META_V2_KEY, '{not json');
perStore.set(PLATFORM_PUBLISH_META_KEY, JSON.stringify({ title: 'احتياطي' }));
assert.equal(loadPlatformPublishMeta('proj-a', undefined, perFake).title, 'احتياطي',
  'corrupt v2 still falls back to legacy v1');
savePlatformPublishMeta({ title: 'نظيف' }, 'proj-a', undefined, perFake);
assert.equal(loadPlatformPublishMeta('proj-a', undefined, perFake).title, 'نظيف', 'save rewrites corrupt v2');
assert.ok(!perStore.has(PLATFORM_PUBLISH_META_KEY), 'v1 removed after rewrite');
assert.ok(!perStore.has(PLATFORM_PUBLISH_META_V2_KEY), 'corrupt v2 removed after rewrite');
perStore.set(PLATFORM_PUBLISH_META_V2_KEY, JSON.stringify({
  good: { title: '  سليم  ', updatedAt: 5 },
  bad: 'nope',
  alsoBad: 42,
  noStamp: { title: 'بدون ختم' },
}));
assert.equal(loadPlatformPublishMeta('good', undefined, perFake).title, 'سليم', 'kept entry normalized');
assert.deepEqual(loadPlatformPublishMeta('bad', undefined, perFake), empty, 'corrupt entry loads empty');
savePlatformPublishMeta({ title: 'جديد' }, 'fresh', undefined, perFake);
const cleaned = JSON.parse(perStore.get(PLATFORM_PUBLISH_META_V3_KEY) as string);
assert.deepEqual(Object.keys(cleaned).sort(), ['fresh', 'good', 'noStamp', 'proj-a'],
  'corrupt v2 entries dropped on migration, good ones + existing v3 kept');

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
savePlatformPublishMeta({ title: 'الأحدث' }, 'brand-new', undefined, pruneFake);
assert.ok(!pruneStore.has(PLATFORM_PUBLISH_META_V2_KEY), 'v2 removed after migration+prune');
const pruned = JSON.parse(pruneStore.get(PLATFORM_PUBLISH_META_V3_KEY) as string);
assert.equal(Object.keys(pruned).length, PUBLISH_META_MAX_PROJECTS, 'pruned to the cap');
assert.equal(pruned['brand-new'].shared.title, 'الأحدث', 'just-saved project kept');
assert.equal(pruned['old-54'].shared.title, 'old 54', 'migrated entry kept as shared');
assert.ok(pruned['old-54'], 'newest seeded entry kept');
assert.ok(!pruned['old-0'] && !pruned['old-5'], 'oldest seeded entries dropped');
assert.equal(loadPlatformPublishMeta('old-0', undefined, pruneFake).title, '', 'pruned project loads empty');

// Hostile project ids roundtrip as ordinary keys and never pollute
// Object.prototype, whether they arrive as the projectId or inside
// stored JSON.
const hostileStore = new Map<string, string>();
const hostileFake: PlatformPublishMetaStorage = {
  getItem: (key) => hostileStore.get(key) ?? null,
  setItem: (key, value) => { hostileStore.set(key, value); },
  removeItem: (key) => { hostileStore.delete(key); },
};
savePlatformPublishMeta({ title: 'proto' }, '__proto__', undefined, hostileFake);
savePlatformPublishMeta({ title: 'ctor' }, 'constructor', undefined, hostileFake);
assert.equal(loadPlatformPublishMeta('__proto__', undefined, hostileFake).title, 'proto',
  '__proto__ project roundtrips');
assert.equal(loadPlatformPublishMeta('constructor', undefined, hostileFake).title, 'ctor',
  'constructor project roundtrips');
assert.equal(({} as Record<string, unknown>).polluted, undefined, 'no prototype pollution');
assert.equal(({} as Record<string, unknown>).title, undefined, 'meta did not land on prototype');
hostileStore.set(PLATFORM_PUBLISH_META_V2_KEY,
  '{"__proto__":{"title":"stored","updatedAt":1},"x":{"title":"y","updatedAt":2}}');
assert.equal(loadPlatformPublishMeta('__proto__', undefined, hostileFake).title, 'proto',
  'v3 __proto__ entry wins over stale stored v2 entry');
assert.equal(loadPlatformPublishMeta('x', undefined, hostileFake).title, 'y',
  'stored v2 entry without v3 loads as data');
savePlatformPublishMeta({ title: 'z' }, 'x', undefined, hostileFake);
assert.equal(({} as Record<string, unknown>).polluted, undefined,
  'rewriting a map with __proto__ key stays clean');
assert.equal(loadPlatformPublishMeta('__proto__', undefined, hostileFake).title, 'proto',
  '__proto__ entry preserved across another save');

// Per-platform variants (v3): TikTok and YouTube keep independent text
// in one project, the shared slot is untouched by variant saves (and
// vice versa), a third platform falls back to shared, and
// custom/generic/unknown/empty platforms all mean the shared slot.
const platStore = new Map<string, string>();
const platFake: PlatformPublishMetaStorage = {
  getItem: (key) => platStore.get(key) ?? null,
  setItem: (key, value) => { platStore.set(key, value); },
  removeItem: (key) => { platStore.delete(key); },
};
savePlatformPublishMeta({ title: 'مشترك', description: 'وصف مشترك' }, 'proj', undefined, platFake);
assert.equal(loadPlatformPublishMeta('proj', 'tiktok', platFake).title, 'مشترك',
  'platform without variant falls back to shared');
savePlatformPublishMeta({ title: 'تيك توك بس', hashtags: 'tt' }, 'proj', 'tiktok', platFake);
savePlatformPublishMeta({ title: 'يوتيوب', description: 'وصف يوتيوب طويل' }, 'proj', 'youtube', platFake);
assert.equal(loadPlatformPublishMeta('proj', 'tiktok', platFake).title, 'تيك توك بس');
assert.equal(loadPlatformPublishMeta('proj', 'youtube', platFake).description, 'وصف يوتيوب طويل');
assert.equal(loadPlatformPublishMeta('proj', 'instagram-reels', platFake).title, 'مشترك',
  'third platform still falls back to shared');
assert.equal(loadPlatformPublishMeta('proj', undefined, platFake).title, 'مشترك',
  'variant saves left shared untouched');
savePlatformPublishMeta({ title: 'مشترك جديد' }, 'proj', 'custom', platFake);
assert.equal(loadPlatformPublishMeta('proj', 'tiktok', platFake).title, 'تيك توك بس',
  'shared save left variants untouched');
assert.equal(loadPlatformPublishMeta('proj', 'generic', platFake).title, 'مشترك جديد',
  'generic reads shared');
assert.equal(loadPlatformPublishMeta('proj', 'nope-unknown', platFake).title, 'مشترك جديد',
  'unknown platform reads shared');
assert.equal(loadPlatformPublishMeta('proj', '', platFake).title, 'مشترك جديد',
  'empty platform reads shared');
savePlatformPublishMeta({ title: 'منصة وهمية' }, 'proj', 'nope-unknown', platFake);
assert.equal(loadPlatformPublishMeta('proj', undefined, platFake).title, 'منصة وهمية',
  'unknown platform saves to shared');
assert.equal(loadPlatformPublishMeta('proj', 'youtube', platFake).title, 'يوتيوب',
  'other variant preserved across shared saves');
// Clearing a variant is a real empty variant, not a shared fallback.
savePlatformPublishMeta(empty, 'proj', 'tiktok', platFake);
assert.deepEqual(loadPlatformPublishMeta('proj', 'tiktok', platFake), empty,
  'cleared variant stays empty');
assert.equal(loadPlatformPublishMeta('other-proj', 'tiktok', platFake).title, '',
  'variants do not leak into another project');
savePlatformPublishMeta({ title: 'مشروع تاني' }, 'other-proj', 'tiktok', platFake);
assert.equal(loadPlatformPublishMeta('proj', 'youtube', platFake).title, 'يوتيوب',
  'other project save preserves this project');

// WhatsApp Status (seventh preset) gets its own variant slot; a v3
// record written before it existed (no whatsapp-status key) loads
// fine and the platform starts from the shared text.
const waStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify({
    'wa-proj': {
      shared: { title: 'مشترك قديم', description: 'وصف مشترك', hashtags: '#ai', pinnedComment: '' },
      platforms: { tiktok: { title: 'تيك قديم', description: '', hashtags: '', pinnedComment: '' } },
      updatedAt: 3,
    },
  })],
]);
const waFake: PlatformPublishMetaStorage = {
  getItem: (key) => waStore.get(key) ?? null,
  setItem: (key, value) => { waStore.set(key, value); },
  removeItem: (key) => { waStore.delete(key); },
};
assert.equal(loadPlatformPublishMeta('wa-proj', 'whatsapp-status', waFake).title,
  'مشترك قديم', 'old v3 record without whatsapp slot starts from shared');
savePlatformPublishMeta(
  { title: 'حالة واتساب', description: 'كابشن الحالة' }, 'wa-proj', 'whatsapp-status', waFake,
);
assert.equal(loadPlatformPublishMeta('wa-proj', 'whatsapp-status', waFake).title, 'حالة واتساب');
assert.equal(loadPlatformPublishMeta('wa-proj', 'whatsapp-status', waFake).description,
  'كابشن الحالة');
assert.equal(loadPlatformPublishMeta('wa-proj', 'tiktok', waFake).title, 'تيك قديم',
  'whatsapp variant save left the tiktok variant untouched');
assert.equal(loadPlatformPublishMeta('wa-proj', undefined, waFake).title, 'مشترك قديم',
  'whatsapp variant save left shared untouched');
assert.equal(loadPlatformPublishMeta('other-proj', 'whatsapp-status', waFake).title, '',
  'whatsapp variant does not leak into another project');

// LinkedIn (eighth preset) gets its own variant slot; a v3 record
// written before it existed (no linkedin key) loads fine and the
// platform starts from the shared text.
const liStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify({
    'li-proj': {
      shared: { title: 'مشترك قديم', description: 'وصف مشترك', hashtags: '#ai', pinnedComment: '' },
      platforms: { tiktok: { title: 'تيك قديم', description: '', hashtags: '', pinnedComment: '' } },
      updatedAt: 3,
    },
  })],
]);
const liFake: PlatformPublishMetaStorage = {
  getItem: (key) => liStore.get(key) ?? null,
  setItem: (key, value) => { liStore.set(key, value); },
  removeItem: (key) => { liStore.delete(key); },
};
assert.equal(loadPlatformPublishMeta('li-proj', 'linkedin', liFake).title,
  'مشترك قديم', 'old v3 record without linkedin slot starts from shared');
savePlatformPublishMeta(
  { title: 'منشور لينكدإن', description: 'نص المنشور' }, 'li-proj', 'linkedin', liFake,
);
assert.equal(loadPlatformPublishMeta('li-proj', 'linkedin', liFake).title, 'منشور لينكدإن');
assert.equal(loadPlatformPublishMeta('li-proj', 'linkedin', liFake).description,
  'نص المنشور');
assert.equal(loadPlatformPublishMeta('li-proj', 'tiktok', liFake).title, 'تيك قديم',
  'linkedin variant save left the tiktok variant untouched');
assert.equal(loadPlatformPublishMeta('li-proj', undefined, liFake).title, 'مشترك قديم',
  'linkedin variant save left shared untouched');
assert.equal(loadPlatformPublishMeta('other-proj', 'linkedin', liFake).title, '',
  'linkedin variant does not leak into another project');

// Snapchat Spotlight (ninth preset) gets its own variant slot; a v3
// record written before it existed (no snapchat-spotlight key) loads
// fine and the platform starts from the shared text.
const snapStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify({
    'snap-proj': {
      shared: { title: 'مشترك قديم', description: 'وصف مشترك', hashtags: '#ai', pinnedComment: '' },
      platforms: { tiktok: { title: 'تيك قديم', description: '', hashtags: '', pinnedComment: '' } },
      updatedAt: 3,
    },
  })],
]);
const snapFake: PlatformPublishMetaStorage = {
  getItem: (key) => snapStore.get(key) ?? null,
  setItem: (key, value) => { snapStore.set(key, value); },
  removeItem: (key) => { snapStore.delete(key); },
};
assert.equal(loadPlatformPublishMeta('snap-proj', 'snapchat-spotlight', snapFake).title,
  'مشترك قديم', 'old v3 record without snapchat-spotlight slot starts from shared');
savePlatformPublishMeta(
  { title: 'سبوتلايت سناب', description: 'وصف قصير' }, 'snap-proj', 'snapchat-spotlight', snapFake,
);
assert.equal(loadPlatformPublishMeta('snap-proj', 'snapchat-spotlight', snapFake).title, 'سبوتلايت سناب');
assert.equal(loadPlatformPublishMeta('snap-proj', 'snapchat-spotlight', snapFake).description,
  'وصف قصير');
assert.equal(loadPlatformPublishMeta('snap-proj', 'tiktok', snapFake).title, 'تيك قديم',
  'snapchat-spotlight variant save left the tiktok variant untouched');
assert.equal(loadPlatformPublishMeta('snap-proj', undefined, snapFake).title, 'مشترك قديم',
  'snapchat-spotlight variant save left shared untouched');
assert.equal(loadPlatformPublishMeta('other-proj', 'snapchat-spotlight', snapFake).title, '',
  'snapchat-spotlight variant does not leak into another project');

// X (Twitter, tenth preset) gets its own variant slot; a v3
// record written before it existed (no x-video key) loads
// fine and the platform starts from the shared text.
const xStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify({
    'x-proj': {
      shared: { title: 'مشترك قديم', description: 'وصف مشترك', hashtags: '#ai', pinnedComment: '' },
      platforms: { tiktok: { title: 'تيك قديم', description: '', hashtags: '', pinnedComment: '' } },
      updatedAt: 3,
    },
  })],
]);
const xFake: PlatformPublishMetaStorage = {
  getItem: (key) => xStore.get(key) ?? null,
  setItem: (key, value) => { xStore.set(key, value); },
  removeItem: (key) => { xStore.delete(key); },
};
assert.equal(loadPlatformPublishMeta('x-proj', 'x-video', xFake).title,
  'مشترك قديم', 'old v3 record without x-video slot starts from shared');
savePlatformPublishMeta(
  { title: 'منشور إكس', description: 'نص قصير' }, 'x-proj', 'x-video', xFake,
);
assert.equal(loadPlatformPublishMeta('x-proj', 'x-video', xFake).title, 'منشور إكس');
assert.equal(loadPlatformPublishMeta('x-proj', 'x-video', xFake).description,
  'نص قصير');
assert.equal(loadPlatformPublishMeta('x-proj', 'tiktok', xFake).title, 'تيك قديم',
  'x-video variant save left the tiktok variant untouched');
assert.equal(loadPlatformPublishMeta('x-proj', undefined, xFake).title, 'مشترك قديم',
  'x-video variant save left shared untouched');
assert.equal(loadPlatformPublishMeta('other-proj', 'x-video', xFake).title, '',
  'x-video variant does not leak into another project');

// Threads (eleventh preset) gets its own variant slot; a v3
// record written before it existed (no threads key) loads
// fine and the platform starts from the shared text.
const threadsStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify({
    'threads-proj': {
      shared: { title: 'مشترك قديم', description: 'وصف مشترك', hashtags: '#ai', pinnedComment: '' },
      platforms: { tiktok: { title: 'تيك قديم', description: '', hashtags: '', pinnedComment: '' } },
      updatedAt: 3,
    },
  })],
]);
const threadsFake: PlatformPublishMetaStorage = {
  getItem: (key) => threadsStore.get(key) ?? null,
  setItem: (key, value) => { threadsStore.set(key, value); },
  removeItem: (key) => { threadsStore.delete(key); },
};
assert.equal(loadPlatformPublishMeta('threads-proj', 'threads', threadsFake).title,
  'مشترك قديم', 'old v3 record without threads slot starts from shared');
savePlatformPublishMeta(
  { title: 'منشور ثريدز', description: 'نص قصير' }, 'threads-proj', 'threads', threadsFake,
);
assert.equal(loadPlatformPublishMeta('threads-proj', 'threads', threadsFake).title, 'منشور ثريدز');
assert.equal(loadPlatformPublishMeta('threads-proj', 'threads', threadsFake).description,
  'نص قصير');
assert.equal(loadPlatformPublishMeta('threads-proj', 'tiktok', threadsFake).title, 'تيك قديم',
  'threads variant save left the tiktok variant untouched');
assert.equal(loadPlatformPublishMeta('threads-proj', undefined, threadsFake).title, 'مشترك قديم',
  'threads variant save left shared untouched');
assert.equal(loadPlatformPublishMeta('other-proj', 'threads', threadsFake).title, '',
  'threads variant does not leak into another project');

// Kwai (twelfth preset) gets its own variant slot; a v3
// record written before it existed (no kwai key) loads
// fine and the platform starts from the shared text.
const kwaiStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify({
    'kwai-proj': {
      shared: { title: 'مشترك قديم', description: 'وصف مشترك', hashtags: '#ai', pinnedComment: '' },
      platforms: { tiktok: { title: 'تيك قديم', description: '', hashtags: '', pinnedComment: '' } },
      updatedAt: 3,
    },
  })],
]);
const kwaiFake: PlatformPublishMetaStorage = {
  getItem: (key) => kwaiStore.get(key) ?? null,
  setItem: (key, value) => { kwaiStore.set(key, value); },
  removeItem: (key) => { kwaiStore.delete(key); },
};
assert.equal(loadPlatformPublishMeta('kwai-proj', 'kwai', kwaiFake).title,
  'مشترك قديم', 'old v3 record without kwai slot starts from shared');
savePlatformPublishMeta(
  { title: 'منشور كواي', description: 'نص قصير' }, 'kwai-proj', 'kwai', kwaiFake,
);
assert.equal(loadPlatformPublishMeta('kwai-proj', 'kwai', kwaiFake).title, 'منشور كواي');
assert.equal(loadPlatformPublishMeta('kwai-proj', 'kwai', kwaiFake).description,
  'نص قصير');
assert.equal(loadPlatformPublishMeta('kwai-proj', 'tiktok', kwaiFake).title, 'تيك قديم',
  'kwai variant save left the tiktok variant untouched');
assert.equal(loadPlatformPublishMeta('kwai-proj', undefined, kwaiFake).title, 'مشترك قديم',
  'kwai variant save left shared untouched');
assert.equal(loadPlatformPublishMeta('other-proj', 'kwai', kwaiFake).title, '',
  'kwai variant does not leak into another project');

// Pinterest (thirteenth preset) gets its own variant slot; a v3
// record written before it existed (no pinterest key) loads
// fine and the platform starts from the shared text.
const pinterestStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify({
    'pinterest-proj': {
      shared: { title: 'مشترك قديم', description: 'وصف مشترك', hashtags: '#ai', pinnedComment: '' },
      platforms: { tiktok: { title: 'تيك قديم', description: '', hashtags: '', pinnedComment: '' } },
      updatedAt: 3,
    },
  })],
]);
const pinterestFake: PlatformPublishMetaStorage = {
  getItem: (key) => pinterestStore.get(key) ?? null,
  setItem: (key, value) => { pinterestStore.set(key, value); },
  removeItem: (key) => { pinterestStore.delete(key); },
};
assert.equal(loadPlatformPublishMeta('pinterest-proj', 'pinterest', pinterestFake).title,
  'مشترك قديم', 'old v3 record without pinterest slot starts from shared');
savePlatformPublishMeta(
  { title: 'منشور بنترست', description: 'نص قصير' }, 'pinterest-proj', 'pinterest', pinterestFake,
);
assert.equal(loadPlatformPublishMeta('pinterest-proj', 'pinterest', pinterestFake).title, 'منشور بنترست');
assert.equal(loadPlatformPublishMeta('pinterest-proj', 'pinterest', pinterestFake).description,
  'نص قصير');
assert.equal(loadPlatformPublishMeta('pinterest-proj', 'tiktok', pinterestFake).title, 'تيك قديم',
  'pinterest variant save left the tiktok variant untouched');
assert.equal(loadPlatformPublishMeta('pinterest-proj', undefined, pinterestFake).title, 'مشترك قديم',
  'pinterest variant save left shared untouched');
assert.equal(loadPlatformPublishMeta('other-proj', 'pinterest', pinterestFake).title, '',
  'pinterest variant does not leak into another project');

// Telegram (fourteenth preset) gets its own variant slot; a v3
// record written before it existed (no telegram key) loads
// fine and the platform starts from the shared text.
const telegramStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify({
    'telegram-proj': {
      shared: { title: 'مشترك قديم', description: 'وصف مشترك', hashtags: '#ai', pinnedComment: '' },
      platforms: { tiktok: { title: 'تيك قديم', description: '', hashtags: '', pinnedComment: '' } },
      updatedAt: 3,
    },
  })],
]);
const telegramFake: PlatformPublishMetaStorage = {
  getItem: (key) => telegramStore.get(key) ?? null,
  setItem: (key, value) => { telegramStore.set(key, value); },
  removeItem: (key) => { telegramStore.delete(key); },
};
assert.equal(loadPlatformPublishMeta('telegram-proj', 'telegram', telegramFake).title,
  'مشترك قديم', 'old v3 record without telegram slot starts from shared');
savePlatformPublishMeta(
  { title: 'منشور تيليجرام', description: 'نص قصير' }, 'telegram-proj', 'telegram', telegramFake,
);
assert.equal(loadPlatformPublishMeta('telegram-proj', 'telegram', telegramFake).title, 'منشور تيليجرام');
assert.equal(loadPlatformPublishMeta('telegram-proj', 'telegram', telegramFake).description,
  'نص قصير');
assert.equal(loadPlatformPublishMeta('telegram-proj', 'tiktok', telegramFake).title, 'تيك قديم',
  'telegram variant save left the tiktok variant untouched');
assert.equal(loadPlatformPublishMeta('telegram-proj', undefined, telegramFake).title, 'مشترك قديم',
  'telegram variant save left shared untouched');
assert.equal(loadPlatformPublishMeta('other-proj', 'telegram', telegramFake).title, '',
  'telegram variant does not leak into another project');

// Likee: a v3 record written before it existed (no likee key) loads
// from shared; its variant save stays isolated from other variants,
// shared, and other projects.
const likeeStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify({
    'likee-proj': {
      shared: { title: 'مشترك قديم', description: 'وصف مشترك', hashtags: '#ai', pinnedComment: '' },
      platforms: { tiktok: { title: 'تيك قديم', description: '', hashtags: '', pinnedComment: '' } },
      updatedAt: 3,
    },
  })],
]);
const likeeFake: PlatformPublishMetaStorage = {
  getItem: (key) => likeeStore.get(key) ?? null,
  setItem: (key, value) => { likeeStore.set(key, value); },
  removeItem: (key) => { likeeStore.delete(key); },
};
assert.equal(loadPlatformPublishMeta('likee-proj', 'likee', likeeFake).title,
  'مشترك قديم', 'old v3 record without likee slot starts from shared');
savePlatformPublishMeta(
  { title: 'منشور لايكي', description: 'نص قصير' }, 'likee-proj', 'likee', likeeFake,
);
assert.equal(loadPlatformPublishMeta('likee-proj', 'likee', likeeFake).title, 'منشور لايكي');
assert.equal(loadPlatformPublishMeta('likee-proj', 'likee', likeeFake).description,
  'نص قصير');
assert.equal(loadPlatformPublishMeta('likee-proj', 'tiktok', likeeFake).title, 'تيك قديم',
  'likee variant save left the tiktok variant untouched');
assert.equal(loadPlatformPublishMeta('likee-proj', undefined, likeeFake).title, 'مشترك قديم',
  'likee variant save left shared untouched');
assert.equal(loadPlatformPublishMeta('other-proj', 'likee', likeeFake).title, '',
  'likee variant does not leak into another project');

// Migration: v2 with 3 projects, first save is a platform variant of
// project A — ALL v2 entries land in v3 as shared slots, v2 is
// removed, and B/C text is intact. A's variant does not clobber A's
// migrated shared text.
const mig3Store = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V2_KEY, JSON.stringify({
    'proj-a': { title: 'أ قديم', updatedAt: 300 },
    'proj-b': { title: 'ب قديم', description: 'وصف ب', updatedAt: 200 },
    'proj-c': { title: 'ج قديم', hashtags: '#c', updatedAt: 100 },
  })],
]);
const mig3Fake: PlatformPublishMetaStorage = {
  getItem: (key) => mig3Store.get(key) ?? null,
  setItem: (key, value) => { mig3Store.set(key, value); },
  removeItem: (key) => { mig3Store.delete(key); },
};
assert.equal(loadPlatformPublishMeta('proj-b', 'tiktok', mig3Fake).title, 'ب قديم',
  'pre-migration platform load falls back to v2 shared');
savePlatformPublishMeta({ title: 'أ تيك توك' }, 'proj-a', 'tiktok', mig3Fake);
assert.ok(mig3Store.has(PLATFORM_PUBLISH_META_V3_KEY), 'v3 written');
assert.ok(!mig3Store.has(PLATFORM_PUBLISH_META_V2_KEY), 'v2 removed after full migration');
const mig3 = JSON.parse(mig3Store.get(PLATFORM_PUBLISH_META_V3_KEY) as string);
assert.deepEqual(Object.keys(mig3).sort(), ['proj-a', 'proj-b', 'proj-c'],
  'all 3 v2 projects migrated, none dropped');
assert.equal(mig3['proj-b'].shared.title, 'ب قديم', 'B migrated as shared');
assert.equal(mig3['proj-c'].shared.hashtags, '#c', 'C migrated as shared');
assert.equal(loadPlatformPublishMeta('proj-a', 'tiktok', mig3Fake).title, 'أ تيك توك');
assert.equal(loadPlatformPublishMeta('proj-a', undefined, mig3Fake).title, 'أ قديم',
  'A shared survived its variant save');
assert.equal(loadPlatformPublishMeta('proj-b', undefined, mig3Fake).description, 'وصف ب',
  'B text intact on load');
assert.equal(loadPlatformPublishMeta('proj-c', 'youtube', mig3Fake).title, 'ج قديم',
  'C text intact via platform fallback');

// v1 claim into shared on a variant-first save; no leak afterwards.
// And when the project already has v3 text, v1 is superseded (removed,
// never overwriting or leaking into a second project).
const claimStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_KEY, JSON.stringify({ title: 'قديم مشترك' })],
]);
const claimFake: PlatformPublishMetaStorage = {
  getItem: (key) => claimStore.get(key) ?? null,
  setItem: (key, value) => { claimStore.set(key, value); },
  removeItem: (key) => { claimStore.delete(key); },
};
savePlatformPublishMeta({ title: 'تيك توك جديد' }, 'claimer', 'tiktok', claimFake);
assert.equal(loadPlatformPublishMeta('claimer', undefined, claimFake).title, 'قديم مشترك',
  'v1 claimed into shared on variant-first save');
assert.equal(loadPlatformPublishMeta('claimer', 'tiktok', claimFake).title, 'تيك توك جديد');
assert.ok(!claimStore.has(PLATFORM_PUBLISH_META_KEY), 'v1 removed after claim');
assert.deepEqual(loadPlatformPublishMeta('second', 'tiktok', claimFake), empty,
  'claimed v1 cannot leak into a second project');
claimStore.set(PLATFORM_PUBLISH_META_KEY, JSON.stringify({ title: 'شبح قديم' }));
savePlatformPublishMeta({ title: 'يوتيوب المطالب' }, 'claimer', 'youtube', claimFake);
assert.equal(loadPlatformPublishMeta('claimer', undefined, claimFake).title, 'قديم مشترك',
  'lingering v1 never overwrites existing v3 shared');
assert.ok(!claimStore.has(PLATFORM_PUBLISH_META_KEY), 'superseded v1 removed');
assert.deepEqual(loadPlatformPublishMeta('second', undefined, claimFake), empty,
  'superseded v1 cannot leak into a second project');

// Corrupt v3 shapes fall back (to v2/v1 when present, else empty);
// corrupt variant entries drop while good variants/shared survive.
const corrupt3Store = new Map<string, string>();
const corrupt3Fake: PlatformPublishMetaStorage = {
  getItem: (key) => corrupt3Store.get(key) ?? null,
  setItem: (key, value) => { corrupt3Store.set(key, value); },
  removeItem: (key) => { corrupt3Store.delete(key); },
};
for (const corrupt of ['{not json', '"just a string"', '42', '[1,2]', 'null']) {
  corrupt3Store.set(PLATFORM_PUBLISH_META_V3_KEY, corrupt);
  assert.deepEqual(loadPlatformPublishMeta('proj', 'tiktok', corrupt3Fake), empty,
    `corrupt v3 ${corrupt} loads empty`);
}
corrupt3Store.set(PLATFORM_PUBLISH_META_V3_KEY, '{not json');
corrupt3Store.set(PLATFORM_PUBLISH_META_V2_KEY,
  JSON.stringify({ proj: { title: 'من v2', updatedAt: 1 } }));
assert.equal(loadPlatformPublishMeta('proj', 'tiktok', corrupt3Fake).title, 'من v2',
  'corrupt v3 still falls back to v2 shared');
corrupt3Store.set(PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify({
  proj: {
    shared: { title: '  مشترك سليم  ' },
    platforms: {
      tiktok: { title: 'تيك سليم' },
      youtube: 'nope',
      'instagram-reels': 42,
      'unknown-platform': { title: 'شبح' },
    },
    updatedAt: 5,
  },
  broken: 'nope',
  variantOnly: { platforms: { tiktok: { title: 'بس تيك' } }, updatedAt: 6 },
}));
assert.equal(loadPlatformPublishMeta('proj', 'tiktok', corrupt3Fake).title, 'تيك سليم',
  'good variant survives corrupt siblings');
assert.equal(loadPlatformPublishMeta('proj', 'youtube', corrupt3Fake).title, 'مشترك سليم',
  'corrupt variant falls back to shared');
assert.equal(loadPlatformPublishMeta('variantOnly', 'tiktok', corrupt3Fake).title, 'بس تيك');
savePlatformPublishMeta({ title: 'جديد' }, 'fresh3', 'tiktok', corrupt3Fake);
const cleaned3 = JSON.parse(corrupt3Store.get(PLATFORM_PUBLISH_META_V3_KEY) as string);
assert.deepEqual(Object.keys(cleaned3).sort(), ['fresh3', 'proj', 'variantOnly'],
  'corrupt project entries dropped on save, good ones kept');
assert.deepEqual(Object.keys(cleaned3.proj.platforms), ['tiktok'],
  'corrupt/unknown variants dropped on save');
assert.ok(!corrupt3Store.has(PLATFORM_PUBLISH_META_V2_KEY), 'v2 migrated+removed');

// Hostile platform keys inside stored JSON and hostile project ids with
// variants: ordinary keys, no prototype pollution, roundtrip intact.
const hostile3Store = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V3_KEY,
    '{"__proto__":{"shared":{"title":"مشترك بروتو"},"platforms":{"__proto__":{"title":"polluted"},"constructor":{"title":"polluted"},"tiktok":{"title":"تيك بروتو"}},"updatedAt":1}}'],
]);
const hostile3Fake: PlatformPublishMetaStorage = {
  getItem: (key) => hostile3Store.get(key) ?? null,
  setItem: (key, value) => { hostile3Store.set(key, value); },
  removeItem: (key) => { hostile3Store.delete(key); },
};
assert.equal(loadPlatformPublishMeta('__proto__', 'tiktok', hostile3Fake).title, 'تيك بروتو',
  'hostile project variant loads as data');
assert.equal(loadPlatformPublishMeta('__proto__', '__proto__', hostile3Fake).title, 'مشترك بروتو',
  'hostile platform key means shared, not a variant');
assert.equal(({} as Record<string, unknown>).polluted, undefined, 'no prototype pollution');
savePlatformPublishMeta({ title: 'يوتيوب بروتو' }, '__proto__', 'youtube', hostile3Fake);
savePlatformPublishMeta({ title: 'كونستركتور' }, 'constructor', 'tiktok', hostile3Fake);
assert.equal(loadPlatformPublishMeta('__proto__', 'youtube', hostile3Fake).title, 'يوتيوب بروتو');
assert.equal(loadPlatformPublishMeta('__proto__', 'tiktok', hostile3Fake).title, 'تيك بروتو',
  'hostile project variants preserved across saves');
assert.equal(loadPlatformPublishMeta('constructor', 'tiktok', hostile3Fake).title, 'كونستركتور');
assert.equal(({} as Record<string, unknown>).polluted, undefined,
  'rewriting hostile keys stays clean');
assert.equal(({} as Record<string, unknown>).title, undefined, 'meta did not land on prototype');

// No-removeItem storage: v3 save + migration still work, legacy keys
// linger but v3 wins on every load.
const lingerStore = new Map<string, string>([
  [PLATFORM_PUBLISH_META_V2_KEY, JSON.stringify({ a: { title: 'أ v2', updatedAt: 1 } })],
  [PLATFORM_PUBLISH_META_KEY, JSON.stringify({ title: 'v1' })],
]);
const lingerFake: PlatformPublishMetaStorage = {
  getItem: (key) => lingerStore.get(key) ?? null,
  setItem: (key, value) => { lingerStore.set(key, value); },
};
savePlatformPublishMeta({ title: 'أ تيك' }, 'a', 'tiktok', lingerFake);
assert.equal(loadPlatformPublishMeta('a', 'tiktok', lingerFake).title, 'أ تيك',
  'variant save works without removeItem');
assert.equal(loadPlatformPublishMeta('a', undefined, lingerFake).title, 'أ v2',
  'migrated shared wins over lingering v1/v2');
savePlatformPublishMeta({ title: 'أ مشترك جديد' }, 'a', undefined, lingerFake);
assert.equal(loadPlatformPublishMeta('a', undefined, lingerFake).title, 'أ مشترك جديد',
  'lingering v2 does not overwrite newer v3 shared');

// Whitespace projectId keeps legacy v1 behavior even with a platform.
const wsStore = new Map<string, string>();
const wsFake: PlatformPublishMetaStorage = {
  getItem: (key) => wsStore.get(key) ?? null,
  setItem: (key, value) => { wsStore.set(key, value); },
  removeItem: (key) => { wsStore.delete(key); },
};
savePlatformPublishMeta({ title: 'ليجاسي' }, '   ', 'tiktok', wsFake);
assert.ok(wsStore.has(PLATFORM_PUBLISH_META_KEY), 'whitespace id writes legacy v1');
assert.ok(!wsStore.has(PLATFORM_PUBLISH_META_V3_KEY), 'whitespace id writes no v3');
assert.equal(loadPlatformPublishMeta('  ', 'tiktok', wsFake).title, 'ليجاسي',
  'whitespace id loads legacy v1');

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
  'useState<PlatformPublishMeta>(\n    () => loadPlatformPublishMeta(projectId, metaPlatform),',
  'savePlatformPublishMeta(next, projectId, metaPlatform)',
  'setMetaPlatform(id);',
  'setPublishMeta(loadPlatformPublishMeta(projectId, id));',
  "t('每个平台在该项目中保留自己的发布文本。')",
  'projectId: string;',
  'projectId={projectId}',
  'platformPublishPack(base, presetId, video.codec, canvas, publishMeta, { hasSubtitles, chaptersText: youtubeChaptersText })',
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
  'maxLength={PUBLISH_PINNED_COMMENT_MAX}',
  'rows={2}',
]) {
  assert.ok(tabs.includes(token), `ExportDialogTabs wires ${token}`);
}
assert.equal(tabs.split('disabled={busy}').length - 1 >= 3, true,
  'meta fields disabled while busy');
assert.ok(
  tabs.indexOf("t('发布标题')") < tabs.indexOf("t('下载发布包')"),
  'meta fields sit above the publish-pack button',
);
assert.ok(
  tabs.indexOf("t('每个平台在该项目中保留自己的发布文本。')") < tabs.indexOf("t('发布标题')"),
  'per-platform hint sits above the meta fields',
);
// manual() must not touch the meta platform: a manual tweak flipping
// presetId to 'custom' keeps the visible publish text as-is.
const manualBody = tabs.slice(tabs.indexOf('const manual'), tabs.indexOf('// Cover image'));
assert.ok(manualBody.length > 0, 'manual() found');
for (const forbidden of ['metaPlatform', 'setPublishMeta', 'loadPlatformPublishMeta']) {
  assert.ok(!manualBody.includes(forbidden), `manual() does not touch ${forbidden}`);
}
const chooseBody = tabs.slice(tabs.indexOf('const choosePreset'), tabs.indexOf('const manual'));
assert.ok(chooseBody.includes('setMetaPlatform(id);'), 'choosePreset switches meta platform');
assert.ok(chooseBody.includes('loadPlatformPublishMeta(projectId, id)'),
  'choosePreset reloads that platform variant');

// Threading guard: projectId flows ExportDialog -> ExportDialogMain ->
// ExportTabContent so the video tab keys publish meta by project.
const dialog = readFileSync(new URL('./ExportDialog.tsx', import.meta.url), 'utf8');
assert.ok(dialog.includes('projectId={projectId}'),
  'ExportDialog passes projectId to ExportDialogMain');
const dialogMain = readFileSync(new URL('./ExportDialogMain.tsx', import.meta.url), 'utf8');
assert.ok(dialogMain.includes('projectId: string'), 'ExportDialogMain declares projectId');
assert.ok(dialogMain.includes('projectId={projectId}'),
  'ExportDialogMain passes projectId to ExportTabContent');

console.log('platformPublishMeta.verify OK (normalize caps/controls incl. pinned comment + old-shape records, hashtags #/dedupe, legacy + per-project + per-platform storage, v1 claim/supersede, v2 full migration, corrupt fallback, prune to 50, hostile project/platform ids, filled pack, placeholder pack unchanged)');
