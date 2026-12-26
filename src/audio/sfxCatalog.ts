// Metadata only. No external audio URL, fetch, audition, generation, or bundled
// media is added. CC0 is the source page's declaration, not a warranty.
export const CC0_URL = 'https://creativecommons.org/publicdomain/zero/1.0/';
export interface SfxSource {
  id: string;
  title: string;
  titleAr: string;
  creator: string;
  sourceUrl: string;
  license: 'CC0-1.0';
  licenseUrl: typeof CC0_URL;
  checkedAt: string;
}
function source(id: string, title: string, titleAr: string, creator: string): SfxSource {
  return { id: 'freesound-' + id, title, titleAr, creator,
    sourceUrl: 'https://freesound.org/people/' + creator + '/sounds/' + id + '/',
    license: 'CC0-1.0', licenseUrl: CC0_URL, checkedAt: '2026-12-25' };
}
export const CC0_SFX_SOURCES: readonly SfxSource[] = [
  source('108334', 'whoosh-click01.wav', 'مرور سريع ونقرة', 'Qat'),
  source('816262', 'Broomstick whoosh 3 - Quiet - OKM1', 'حركة عصا هادئة', 'Sadiquecat'),
  source('233057', 'Keyboard.wav', 'كتابة على لوحة المفاتيح', 'LukeUPF'),
  source('353125', 'Paper Rustle', 'حفيف الورق', 'BenjaminNelan'),
  source('695545', 'Door Opening, and Closing', 'فتح وإغلاق الباب', 'UnderASpell'),
  source('723156', 'Camera Shutter', 'غالق الكاميرا', 'aGreenGuy'),
];

export interface LocalSfxEntry {
  kind: 'sfx';
  title: string;
  creator: string;
  sourceUrl: string;
  license: 'CC0-1.0';
  licenseUrl: typeof CC0_URL;
  filename: string;
  sha256: string;
}
export interface LocalSfxPack { format: 'openchatcut-sfx-pack@1'; entries: LocalSfxEntry[]; }
const MAX_FILES = 50;
const MAX_FILE_BYTES = 32 * 1024 * 1024;
const MAX_PACK_BYTES = 128 * 1024 * 1024;
export const MAX_SFX_INDEX_BYTES = 128 * 1024;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid pack record');
  return value as Record<string, unknown>;
}
function text(value: unknown, max = 180): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\x00-\x1f]/.test(value)) {
    throw new Error('Invalid metadata text');
  }
  return value.trim();
}
const audioName = /\.(wav|mp3|ogg|flac|m4a|aac|aiff|aif|opus)$/i;
function safeFilename(value: unknown): string {
  const name = text(value, 240);
  if (name !== value || name.startsWith('.') || /[\\/:<>?"|*]/.test(name) || !audioName.test(name)) {
    throw new Error('Use a safe audio filename without paths');
  }
  return name;
}
function safeSource(value: unknown): string {
  const source = text(value, 500);
  const url = new URL(source);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Source must be a public HTTPS page URL');
  }
  return url.href;
}

// The imported index is a user's declaration: require explicit CC0, provenance,
// nonmusical kind and integrity hash, never infer any license from the filename.
export function parseLocalSfxPack(source: string): LocalSfxPack {
  if (new TextEncoder().encode(source).length > MAX_SFX_INDEX_BYTES) throw new Error('Pack index is too large');
  const root = record(JSON.parse(source));
  if (root.format !== 'openchatcut-sfx-pack@1' || !Array.isArray(root.entries) ||
      root.entries.length < 1 || root.entries.length > MAX_FILES) {
    throw new Error('Use a version-1 SFX pack with 1–50 entries');
  }
  const names = new Set<string>();
  const entries = root.entries.map((value): LocalSfxEntry => {
    const entry = record(value);
    if (entry.kind !== 'sfx' || entry.license !== 'CC0-1.0' || entry.licenseUrl !== CC0_URL) {
      throw new Error('Only declared nonmusical CC0-1.0 sound effects are supported');
    }
    const filename = safeFilename(entry.filename);
    const key = filename.normalize('NFC').toLowerCase();
    if (names.has(key)) throw new Error('Duplicate audio filename');
    names.add(key);
    if (typeof entry.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256)) throw new Error('Expected lowercase SHA-256');
    return { kind: 'sfx', title: text(entry.title), creator: text(entry.creator),
      sourceUrl: safeSource(entry.sourceUrl), license: 'CC0-1.0',
      licenseUrl: CC0_URL, filename, sha256: entry.sha256 };
  });
  return { format: 'openchatcut-sfx-pack@1', entries };
}

export async function verifyLocalSfxFiles(pack: LocalSfxPack, files: readonly File[]): Promise<File[]> {
  if (files.length !== pack.entries.length) throw new Error('Choose exactly the files in the pack index');
  const byName = new Map<string, File>();
  let total = 0;
  for (const file of files) {
    if (byName.has(file.name) || file.size <= 0 || file.size > MAX_FILE_BYTES) {
      throw new Error('Duplicate, empty, or oversized audio file');
    }
    total += file.size;
    byName.set(file.name, file);
  }
  if (total > MAX_PACK_BYTES) throw new Error('Pack audio exceeds 128 MiB');
  const verified: File[] = [];
  for (const entry of pack.entries) {
    const file = byName.get(entry.filename);
    if (!file || (file.type && !file.type.startsWith('audio/') && file.type !== 'application/octet-stream')) {
      throw new Error('Missing or mismatched local audio file');
    }
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    const hash = Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('');
    if (hash !== entry.sha256) throw new Error('Local audio SHA-256 mismatch');
    verified.push(file);
  }
  return verified;
}

export async function importLocalSfxPack(
  pack: LocalSfxPack,
  files: readonly File[],
  acknowledged: boolean,
  canImport: () => boolean,
  ingest: (file: File) => Promise<unknown>,
): Promise<{ imported: number; complete: boolean }> {
  if (!acknowledged || !canImport()) throw new Error('Explicit rights acknowledgement and manual ingest required');
  // All files are integrity-checked before any import is dispatched.
  const verified = await verifyLocalSfxFiles(pack, files);
  let imported = 0;
  for (const file of verified) {
    if (!canImport()) return { imported, complete: false };
    try { await ingest(file); imported += 1; } catch { return { imported, complete: false }; }
  }
  return { imported, complete: true };
}
