/**
 * Publish metadata behind the publish pack: the title, description,
 * hashtags, and pinned comment the user typed once, persisted per project so the next
 * export's pack downloads filled instead of placeholders every time,
 * without one project's text leaking into another project's pack.
 *
 * Storage v3 ('cc.publishMeta.v3') is a JSON map of projectId to
 * { shared, platforms, updatedAt }: one shared meta plus an independent
 * variant per known platform preset, so a TikTok caption and a YouTube
 * title/description coexist in one project. Unknown / 'custom' /
 * 'generic' platforms use the shared slot. The map is pruned to the
 * most recently updated projects.
 *
 * Migration: v2 held one meta per project for MANY projects, so the
 * first successful v3 save migrates EVERY v2 entry into v3 as that
 * project's shared slot before the v2 key is removed — migrating only
 * the current project would destroy the others' text. The v1 key held
 * one shared meta for every project with no owner; it is claimed into
 * the current project's shared slot only when that project has no
 * shared/variant text yet, and removed on that first v3 save either
 * way: claimed, or superseded by the project's own text, so the old
 * shared text cannot leak into an unrelated project later. Callers
 * without a projectId keep the legacy shared v1 behavior.
 *
 * Pure normalize + injectable storage, following platformSelection.ts:
 * unknown / corrupt stored values fall back to empty fields instead of
 * leaking into the dialog or the pack. Normalization caps lengths and
 * strips control characters (newlines survive in the description and
 * the pinned comment only),
 * and hashtags are canonicalized to '#tag #tag' form.
 */
import { platformPresetById } from './platformPresets';

export const PLATFORM_PUBLISH_META_KEY = 'cc.publishMeta.v1';
export const PLATFORM_PUBLISH_META_V2_KEY = 'cc.publishMeta.v2';
export const PLATFORM_PUBLISH_META_V3_KEY = 'cc.publishMeta.v3';

/** Most projects whose publish meta is kept; older entries prune away. */
export const PUBLISH_META_MAX_PROJECTS = 50;

export const PUBLISH_TITLE_MAX = 200;
// Matches YouTube's 5000-character description ceiling (the advisory in
// platformPublishLimits.ts); the appended hashtag line can still push a
// maxed-out description past it, which is what that warning is for.
export const PUBLISH_DESCRIPTION_MAX = 5000;
export const PUBLISH_HASHTAGS_MAX = 500;
// The first comment the user pins under the post after publishing;
// generous for a link + call to action, well under platform ceilings.
export const PUBLISH_PINNED_COMMENT_MAX = 2000;

export interface PlatformPublishMeta {
  title: string;
  description: string;
  hashtags: string;
  /** First comment to pin under the post; '' when none was typed.
   * Records stored before this field existed load as ''. */
  pinnedComment: string;
}

export const EMPTY_PLATFORM_PUBLISH_META: PlatformPublishMeta = {
  title: '',
  description: '',
  hashtags: '',
  pinnedComment: '',
};

export interface PlatformPublishMetaStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

function stripControls(value: string, allowNewline: boolean): string {
  let out = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 0x7F || (code < 0x20 && !(allowNewline && char === '\n'))) continue;
    out += char;
  }
  return out;
}

function cleanText(raw: unknown, max: number, allowNewline: boolean): string {
  if (typeof raw !== 'string') return '';
  const unified = allowNewline ? raw.replace(/\r\n?/g, '\n') : raw;
  return stripControls(unified, allowNewline).trim().slice(0, max).trimEnd();
}

/**
 * Canonical hashtags: split on whitespace/commas, ensure a leading '#'
 * on every token, drop duplicates case-insensitively (first spelling
 * wins), join with single spaces. Empty / non-string input stays ''.
 * Tokens past the length cap are dropped whole, never cut mid-tag.
 */
export function normalizePublishHashtags(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const seen = new Set<string>();
  const tags: string[] = [];
  let length = 0;
  for (const token of raw.split(/[\s,،]+/u)) {
    const bare = stripControls(token.replace(/^#+/, ''), false);
    if (!bare) continue;
    const key = bare.toLowerCase();
    if (seen.has(key)) continue;
    const tag = `#${bare}`;
    const nextLength = length === 0 ? tag.length : length + 1 + tag.length;
    if (nextLength > PUBLISH_HASHTAGS_MAX) continue;
    seen.add(key);
    tags.push(tag);
    length = nextLength;
  }
  return tags.join(' ');
}

/** Any shape in (older build, hand-edited storage, partial UI state),
 * a complete capped meta out. */
export function normalizePlatformPublishMeta(raw: unknown): PlatformPublishMeta {
  const record = raw && typeof raw === 'object'
    ? raw as Partial<Record<keyof PlatformPublishMeta, unknown>>
    : {};
  return {
    title: cleanText(record.title, PUBLISH_TITLE_MAX, false),
    description: cleanText(record.description, PUBLISH_DESCRIPTION_MAX, true),
    hashtags: normalizePublishHashtags(record.hashtags),
    pinnedComment: cleanText(record.pinnedComment, PUBLISH_PINNED_COMMENT_MAX, true),
  };
}

interface StoredPublishMetaEntry extends PlatformPublishMeta {
  updatedAt: number;
}

/** One project's v3 record. `shared` is null when no shared text was
 * ever stored (variant-only project), so load can still fall back to a
 * legacy v2/v1 text instead of treating "absent" as "cleared". */
interface StoredProjectPublishMeta {
  shared: PlatformPublishMeta | null;
  platforms: Map<string, PlatformPublishMeta>;
  updatedAt: number;
}

function resolveStorage(
  storage?: PlatformPublishMetaStorage,
): PlatformPublishMetaStorage | undefined {
  try {
    return storage ?? globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return !!raw && typeof raw === 'object' && !Array.isArray(raw);
}

/** Empty / whitespace project ids mean "no project": legacy shared meta. */
function projectKey(projectId?: string): string {
  return typeof projectId === 'string' ? projectId.trim() : '';
}

/** A known preset id keeps its own variant; 'custom' / 'generic' /
 * unknown / empty platforms all mean the shared slot (null). */
function platformKey(platform?: string): string | null {
  return typeof platform === 'string' && platformPresetById(platform)
    ? platform
    : null;
}

function stampOf(raw: Record<string, unknown>): number {
  return typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
    ? raw.updatedAt
    : 0;
}

/**
 * The v2 per-project map as a real Map, so hostile project ids like
 * '__proto__' or 'constructor' are ordinary keys and stored JSON can
 * never pollute Object.prototype. Corrupt JSON / non-object roots read
 * as an empty map; corrupt entries are dropped, kept entries are
 * normalized. Never throws.
 */
function readPublishMetaMap(
  store: PlatformPublishMetaStorage | undefined,
): Map<string, StoredPublishMetaEntry> {
  const entries = new Map<string, StoredPublishMetaEntry>();
  try {
    const stored = store?.getItem(PLATFORM_PUBLISH_META_V2_KEY);
    if (!stored) return entries;
    const parsed: unknown = JSON.parse(stored);
    if (!isRecord(parsed)) return entries;
    for (const [id, raw] of Object.entries(parsed)) {
      if (!isRecord(raw)) continue;
      entries.set(id, { ...normalizePlatformPublishMeta(raw), updatedAt: stampOf(raw) });
    }
  } catch {
    // Blocked/corrupt storage reads as "no per-project meta yet".
  }
  return entries;
}

/**
 * The v3 per-project, per-platform map. Same hostile-id safety as v2,
 * extended to platform keys inside `platforms`: both levels are real
 * Maps, unknown platform variants are dropped (they are unreachable —
 * unknown platforms read the shared slot), corrupt shared/variant
 * entries are dropped while good ones survive normalized. Never throws.
 */
function readPublishMetaV3Map(
  store: PlatformPublishMetaStorage | undefined,
): Map<string, StoredProjectPublishMeta> {
  const entries = new Map<string, StoredProjectPublishMeta>();
  try {
    const stored = store?.getItem(PLATFORM_PUBLISH_META_V3_KEY);
    if (!stored) return entries;
    const parsed: unknown = JSON.parse(stored);
    if (!isRecord(parsed)) return entries;
    for (const [id, raw] of Object.entries(parsed)) {
      if (!isRecord(raw)) continue;
      const platforms = new Map<string, PlatformPublishMeta>();
      if (isRecord(raw.platforms)) {
        for (const [platform, variant] of Object.entries(raw.platforms)) {
          if (!platformKey(platform) || !isRecord(variant)) continue;
          platforms.set(platform, normalizePlatformPublishMeta(variant));
        }
      }
      entries.set(id, {
        shared: isRecord(raw.shared) ? normalizePlatformPublishMeta(raw.shared) : null,
        platforms,
        updatedAt: stampOf(raw),
      });
    }
  } catch {
    // Blocked/corrupt storage reads as "no v3 meta yet".
  }
  return entries;
}

/** Legacy v1 shared meta, or null when no v1 value is stored at all. */
function readLegacyPublishMeta(
  store: PlatformPublishMetaStorage | undefined,
): PlatformPublishMeta | null {
  try {
    const stored = store?.getItem(PLATFORM_PUBLISH_META_KEY);
    if (!stored) return null;
    return normalizePlatformPublishMeta(JSON.parse(stored));
  } catch {
    return null;
  }
}

/**
 * With a projectId: that project's variant for a known platform, else
 * its shared meta, else its legacy v2 entry (treated as shared), else
 * the legacy shared v1 meta (migration claim — the first project
 * opened after the upgrade inherits the old text), else empty. A
 * platform with no variant yet therefore starts from the shared text.
 * Without a projectId: the legacy shared meta exactly as before.
 * Corrupt storage loads empty, never throws.
 */
export function loadPlatformPublishMeta(
  projectId?: string,
  platform?: string,
  storage?: PlatformPublishMetaStorage,
): PlatformPublishMeta {
  const store = resolveStorage(storage);
  const id = projectKey(projectId);
  if (!id) return readLegacyPublishMeta(store) ?? { ...EMPTY_PLATFORM_PUBLISH_META };
  const entry = readPublishMetaV3Map(store).get(id);
  const key = platformKey(platform);
  const variant = key ? entry?.platforms.get(key) : undefined;
  if (variant) return { ...variant };
  if (entry?.shared) return { ...entry.shared };
  const legacy = readPublishMetaMap(store).get(id);
  if (legacy) {
    const { title, description, hashtags, pinnedComment } = legacy;
    return { title, description, hashtags, pinnedComment };
  }
  return readLegacyPublishMeta(store) ?? { ...EMPTY_PLATFORM_PUBLISH_META };
}

/** Persists the normalized meta and returns it, so callers can show
 * exactly what was stored. With a projectId the meta lands in that
 * project's v3 record — the variant for a known platform, the shared
 * slot otherwise — preserving the shared text, the other variants, and
 * every other project; the map is pruned to the
 * PUBLISH_META_MAX_PROJECTS most recently updated. The first v3 save
 * also migrates every v2 entry to its project's shared slot and
 * claims/supersedes v1 (see header), removing both legacy keys after
 * a successful write. Without a projectId it writes the legacy shared
 * v1 key. Storage failure is silent: the values still apply to this
 * session's download through component state. */
export function savePlatformPublishMeta(
  meta: Partial<PlatformPublishMeta> | PlatformPublishMeta,
  projectId?: string,
  platform?: string,
  storage?: PlatformPublishMetaStorage,
): PlatformPublishMeta {
  const next = normalizePlatformPublishMeta(meta);
  const store = resolveStorage(storage);
  const id = projectKey(projectId);
  try {
    if (!id) {
      store?.setItem(PLATFORM_PUBLISH_META_KEY, JSON.stringify(next));
      return next;
    }
    const entries = readPublishMetaV3Map(store);
    // Migrate ALL v2 projects into v3 shared slots before v2 removal;
    // an existing v3 shared text wins over its stale v2 copy, a
    // variant-only v3 record gains the v2 text as its shared slot.
    for (const [legacyId, legacy] of readPublishMetaMap(store)) {
      const { title, description, hashtags, pinnedComment } = legacy;
      const existing = entries.get(legacyId);
      if (!existing) {
        entries.set(legacyId, {
          shared: { title, description, hashtags, pinnedComment },
          platforms: new Map(),
          updatedAt: legacy.updatedAt,
        });
      } else if (!existing.shared) {
        existing.shared = { title, description, hashtags, pinnedComment };
        existing.updatedAt = Math.max(existing.updatedAt, legacy.updatedAt);
      }
    }
    const current = entries.get(id) ?? {
      shared: null,
      platforms: new Map<string, PlatformPublishMeta>(),
      updatedAt: 0,
    };
    // v1 claim: only a project with no shared/variant text of its own
    // inherits the ownerless legacy text, into its shared slot. A
    // project that already has text supersedes v1 instead (header).
    if (!current.shared && current.platforms.size === 0) {
      const claimed = readLegacyPublishMeta(store);
      if (claimed) current.shared = claimed;
    }
    const key = platformKey(platform);
    if (key) current.platforms.set(key, next);
    else current.shared = next;
    current.updatedAt = Date.now();
    entries.set(id, current);
    // Prune to the most recently updated projects; the entry just saved
    // is always kept, so hostile future stamps cannot evict fresh text.
    const others = [...entries]
      .filter(([entryId]) => entryId !== id)
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .slice(0, PUBLISH_META_MAX_PROJECTS - 1);
    const kept = new Map<string, StoredProjectPublishMeta>([
      [id, entries.get(id) as StoredProjectPublishMeta],
      ...others,
    ]);
    // Null-prototype objects at both levels: '__proto__' stays an own
    // key in the JSON, as a project id and as a platform key alike.
    const serialized: Record<string, unknown> = Object.create(null);
    for (const [entryId, entry] of kept) {
      const platforms: Record<string, PlatformPublishMeta> = Object.create(null);
      for (const [platformId, variant] of entry.platforms) {
        platforms[platformId] = variant;
      }
      serialized[entryId] = {
        shared: entry.shared ?? { ...EMPTY_PLATFORM_PUBLISH_META },
        platforms,
        updatedAt: entry.updatedAt,
      };
    }
    store?.setItem(PLATFORM_PUBLISH_META_V3_KEY, JSON.stringify(serialized));
    for (const legacyKey of [PLATFORM_PUBLISH_META_V2_KEY, PLATFORM_PUBLISH_META_KEY]) {
      try {
        store?.removeItem?.(legacyKey);
      } catch {
        // A stuck legacy key only risks old text resurfacing where v3
        // has no entry; the save itself already landed, and the next
        // save re-migrates v2 / re-supersedes v1 the same way.
      }
    }
  } catch {
    // Meta still applies for this session when storage is unavailable.
  }
  return next;
}
