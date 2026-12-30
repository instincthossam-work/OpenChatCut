/**
 * Publish metadata behind the publish pack: the title, description, and
 * hashtags the user typed once, persisted so the next export's pack
 * downloads filled instead of placeholders every time.
 *
 * Pure normalize + injectable storage, following platformSelection.ts:
 * unknown / corrupt stored values fall back to empty fields instead of
 * leaking into the dialog or the pack. Normalization caps lengths and
 * strips control characters (newlines survive in the description only),
 * and hashtags are canonicalized to '#tag #tag' form.
 */
export const PLATFORM_PUBLISH_META_KEY = 'cc.publishMeta.v1';

export const PUBLISH_TITLE_MAX = 200;
export const PUBLISH_DESCRIPTION_MAX = 2000;
export const PUBLISH_HASHTAGS_MAX = 500;

export interface PlatformPublishMeta {
  title: string;
  description: string;
  hashtags: string;
}

export const EMPTY_PLATFORM_PUBLISH_META: PlatformPublishMeta = {
  title: '',
  description: '',
  hashtags: '',
};

export interface PlatformPublishMetaStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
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
  };
}

export function loadPlatformPublishMeta(
  storage?: PlatformPublishMetaStorage,
): PlatformPublishMeta {
  try {
    const stored = (storage ?? globalThis.localStorage)
      ?.getItem(PLATFORM_PUBLISH_META_KEY);
    if (!stored) return { ...EMPTY_PLATFORM_PUBLISH_META };
    return normalizePlatformPublishMeta(JSON.parse(stored));
  } catch {
    return { ...EMPTY_PLATFORM_PUBLISH_META };
  }
}

/** Persists the normalized meta and returns it, so callers can show
 * exactly what was stored. Storage failure is silent: the values still
 * apply to this session's download through component state. */
export function savePlatformPublishMeta(
  meta: Partial<PlatformPublishMeta> | PlatformPublishMeta,
  storage?: PlatformPublishMetaStorage,
): PlatformPublishMeta {
  const next = normalizePlatformPublishMeta(meta);
  try {
    (storage ?? globalThis.localStorage)
      ?.setItem(PLATFORM_PUBLISH_META_KEY, JSON.stringify(next));
  } catch {
    // Meta still applies for this session when storage is unavailable.
  }
  return next;
}
