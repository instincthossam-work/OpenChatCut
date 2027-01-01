// Local backup / restore for the server data directory (OPENCHATCUT_DATA_DIR,
// /data in Docker): projects, media, the SQLite project store and
// settings.env (provider keys) all live there, so losing the volume — or a
// bad update — currently means losing everything with no way back.
//
// Archive layout (.tar.gz, written with a small pure-Node ustar writer so the
// tool works anywhere Node runs, no system tar and no new dependencies):
//   manifest.json   format, createdAt, appVersion, fileCount, totalBytes and
//                   a per-file {path, size, sha256} list
//   data/<...>      the data directory contents, verbatim
// Next to the archive sits <archive>.sha256 (sha256sum format). Both files
// are mode 0600: the archive contains settings.env with provider keys.
//
// Restore never writes into the target until the sidecar checksum, the
// manifest and every per-file hash have been verified in a staging folder,
// refuses a non-empty target without an explicit force flag, takes a safety
// backup of the current contents before replacing them, and rejects path
// traversal / absolute paths / escaping symlinks / unsupported entry types.
//
// Nothing is excluded from a backup except the archive being written (and its
// sidecar) when the output happens to live inside the data directory, and
// restore staging folders. A complete copy is worth more than a smaller one:
// caches under /data are not documented well enough to drop safely. Note the
// SQLite store runs in WAL mode — for a perfectly consistent snapshot stop
// the server first (see DEPLOY_AR.md); a backup of a running server is still
// far better than none, and per-file hashes catch a torn copy on restore.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import {
  chmod, lstat, mkdir, mkdtemp, open, readdir, readFile, readlink, rename,
  rm, stat, symlink, writeFile,
} from 'node:fs/promises';
import {
  basename, dirname, isAbsolute, join, relative, resolve, sep,
} from 'node:path';
import { createGunzip, createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Readable, Transform } from 'node:stream';

export const BACKUP_FORMAT = 'openchatcut-data-backup';
export const BACKUP_FORMAT_VERSION = 1;
export const MANIFEST_ENTRY = 'manifest.json';
export const DATA_PREFIX = 'data/';
const STAGING_PREFIX = '.openchatcut-restore-staging-';
const MAX_MANIFEST_BYTES = 64 * 1024 * 1024;

export interface BackupFileEntry {
  /** Path relative to the data directory, posix separators. */
  path: string;
  size: number;
  sha256: string;
}

export interface BackupManifest {
  format: typeof BACKUP_FORMAT;
  formatVersion: number;
  createdAt: string;
  appVersion: string;
  fileCount: number;
  totalBytes: number;
  files: BackupFileEntry[];
}

export interface CreateBackupOptions {
  dataDir: string;
  /** Output archive path, or a directory to create a timestamped archive in. */
  out: string;
  appVersion: string;
  now?: Date;
}

export interface CreateBackupResult {
  archivePath: string;
  checksumPath: string;
  sha256: string;
  manifest: BackupManifest;
  archiveBytes: number;
}

export interface RestoreBackupOptions {
  archivePath: string;
  dataDir: string;
  /** Required to replace a non-empty data directory. */
  force?: boolean;
  /** Skip the <archive>.sha256 sidecar check (explicit escape hatch). */
  skipChecksum?: boolean;
  /** Take a safety backup of current contents before replacing (default). */
  safetyBackup?: boolean;
  /** Where the safety backup goes; default: next to the archive. */
  safetyBackupDir?: string;
  appVersion?: string;
}

export interface RestoreBackupResult {
  manifest: BackupManifest;
  safetyBackupPath: string | null;
  restoredFiles: number;
  restoredBytes: number;
}

export class DataBackupError extends Error {}

// ---------------------------------------------------------------------------
// Path safety
// ---------------------------------------------------------------------------

/** True when `child` is `parent` itself or lives underneath it. */
function isInside(parent: string, child: string): boolean {
  const rel = relative(parent, child);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

/**
 * Validate one archive entry path and return its normalized posix form.
 * Rejects absolute paths, `..` segments, backslashes (a separator on Windows,
 * so `..\..\evil` must never reach path.join there) and empty names.
 */
export function validateEntryPath(raw: string): string {
  if (!raw || raw.includes('\0')) throw new DataBackupError(`invalid archive entry path: ${JSON.stringify(raw)}`);
  if (raw.includes('\\')) throw new DataBackupError(`archive entry path contains a backslash, refusing: ${raw}`);
  let path = raw;
  while (path.startsWith('./')) path = path.slice(2);
  if (path.startsWith('/') || /^[a-zA-Z]:/.test(path)) {
    throw new DataBackupError(`archive entry path is absolute, refusing: ${raw}`);
  }
  const segments = path.split('/').filter((segment) => segment !== '' && segment !== '.');
  if (segments.length === 0) throw new DataBackupError(`invalid archive entry path: ${JSON.stringify(raw)}`);
  if (segments.some((segment) => segment === '..')) {
    throw new DataBackupError(`archive entry path escapes the data directory, refusing: ${raw}`);
  }
  return segments.join('/');
}

/** A symlink may only point inside the restored tree (relative, contained). */
function validateSymlinkTarget(entryPath: string, linkname: string, stagingRoot: string): void {
  if (!linkname || linkname.includes('\0') || linkname.includes('\\') || isAbsolute(linkname)
    || /^[a-zA-Z]:/.test(linkname)) {
    throw new DataBackupError(`symlink ${entryPath} has an unsafe target, refusing: ${linkname}`);
  }
  const target = resolve(stagingRoot, dirname(entryPath), linkname);
  if (!isInside(stagingRoot, target)) {
    throw new DataBackupError(`symlink ${entryPath} points outside the data directory, refusing: ${linkname}`);
  }
}

// ---------------------------------------------------------------------------
// ustar writer
// ---------------------------------------------------------------------------

interface TarEntryInput {
  /** Archive path, posix separators; directories end with '/'. */
  path: string;
  type: 'file' | 'dir' | 'symlink';
  mode?: number;
  mtime?: number;
  linkname?: string;
  /** File contents: small buffer, or a factory streaming from disk. */
  data?: Buffer;
  openData?: () => Readable;
  size?: number;
}

function octalField(value: number, length: number): string {
  const text = Math.max(0, Math.floor(value)).toString(8);
  if (text.length > length - 1) throw new DataBackupError(`tar field overflow: ${value}`);
  return `${text.padStart(length - 1, '0')}\0`;
}

function tarHeader(entry: TarEntryInput, size: number): Buffer {
  const header = Buffer.alloc(512);
  let name = entry.path;
  let prefix = '';
  if (Buffer.byteLength(name) > 100) {
    // ustar prefix split when possible; GNU longname entry otherwise.
    const slash = name.lastIndexOf('/', 155);
    if (slash > 0 && Buffer.byteLength(name.slice(slash + 1)) <= 100
      && Buffer.byteLength(name.slice(0, slash)) <= 155) {
      prefix = name.slice(0, slash);
      name = name.slice(slash + 1);
    }
  }
  header.write(name.slice(0, 100), 0, 100, 'utf8');
  header.write(octalField(entry.mode ?? (entry.type === 'dir' ? 0o755 : 0o644), 8), 100, 8, 'ascii');
  header.write(octalField(0, 8), 108, 8, 'ascii'); // uid
  header.write(octalField(0, 8), 116, 8, 'ascii'); // gid
  header.write(octalField(size, 12), 124, 12, 'ascii');
  header.write(octalField(entry.mtime ?? 0, 12), 136, 12, 'ascii');
  header.write('        ', 148, 8, 'ascii'); // checksum placeholder (spaces)
  header.write(entry.type === 'dir' ? '5' : entry.type === 'symlink' ? '2' : '0', 156, 1, 'ascii');
  if (entry.linkname) header.write(entry.linkname.slice(0, 100), 157, 100, 'utf8');
  header.write('ustar\0', 257, 6, 'ascii');
  header.write('00', 263, 2, 'ascii');
  if (prefix) header.write(prefix, 345, 155, 'utf8');
  let checksum = 0;
  for (const byte of header) checksum += byte;
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
  return header;
}

function needsLongName(path: string): boolean {
  if (Buffer.byteLength(path) <= 100) return false;
  const slash = path.lastIndexOf('/', 155);
  return !(slash > 0 && Buffer.byteLength(path.slice(slash + 1)) <= 100
    && Buffer.byteLength(path.slice(0, slash)) <= 155);
}

async function writeAll(stream: NodeJS.WritableStream, chunk: Buffer): Promise<void> {
  if (!stream.write(chunk)) {
    await new Promise<void>((resolvePromise, reject) => {
      stream.once('drain', resolvePromise);
      stream.once('error', reject);
    });
  }
}

/**
 * Write entries as a .tar.gz. Exported for the verify guard, which crafts
 * hostile archives (traversal entries) the backup path would never produce.
 */
export async function writeTarGzFile(
  archivePath: string,
  entries: TarEntryInput[],
  mode = 0o600,
): Promise<void> {
  const gzip = createGzip({ level: 6 });
  const out = createWriteStream(archivePath, { mode });
  const done = pipeline(gzip, out);
  try {
    for (const entry of entries) {
      if (needsLongName(entry.path)) {
        // GNU longname: an 'L' entry whose data is the real name of the
        // entry that follows. tarHeader only knows file/dir/symlink, so
        // build a file header and patch its typeflag + checksum in place.
        const longName = Buffer.from(`${entry.path}\0`, 'utf8');
        const longHeader = tarHeader(
          { path: '././@LongLink', type: 'file', mode: 0o644, mtime: 0 }, longName.length,
        );
        longHeader.write('L', 156, 1, 'ascii');
        longHeader.write('        ', 148, 8, 'ascii');
        let checksum = 0;
        for (const byte of longHeader) checksum += byte;
        longHeader.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');
        await writeAll(gzip, longHeader);
        await writeAll(gzip, longName);
        const padding = (512 - (longName.length % 512)) % 512;
        if (padding > 0) await writeAll(gzip, Buffer.alloc(padding));
      }
      if (entry.linkname && Buffer.byteLength(entry.linkname) > 100) {
        throw new DataBackupError(`symlink target too long to archive: ${entry.path}`);
      }
      const size = entry.type === 'file' ? (entry.size ?? entry.data?.length ?? 0) : 0;
      await writeAll(gzip, tarHeader(entry, size));
      if (entry.type === 'file' && size > 0) {
        if (entry.data) {
          await writeAll(gzip, entry.data);
        } else if (entry.openData) {
          for await (const chunk of entry.openData()) {
            await writeAll(gzip, Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
          }
        } else {
          throw new DataBackupError(`tar entry ${entry.path} has size but no data source`);
        }
        const padding = (512 - (size % 512)) % 512;
        if (padding > 0) await writeAll(gzip, Buffer.alloc(padding));
      }
    }
    await writeAll(gzip, Buffer.alloc(1024)); // two zero blocks: end of archive
    gzip.end();
    await done;
  } catch (error) {
    gzip.destroy();
    out.destroy();
    await done.catch(() => undefined);
    throw error;
  }
}

// ---------------------------------------------------------------------------
// tar.gz reader (streaming; validates every entry before it touches disk)
// ---------------------------------------------------------------------------

interface TarEntryHeader {
  path: string;
  type: 'file' | 'dir' | 'symlink';
  mode: number;
  size: number;
  linkname: string;
}

function parseOctal(block: Buffer, offset: number, length: number): number {
  const text = block.toString('ascii', offset, offset + length).replace(/\0.*$/, '').trim();
  if (!text) return 0;
  const value = Number.parseInt(text, 8);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DataBackupError('corrupt archive: bad numeric field in tar header');
  }
  return value;
}

function readString(block: Buffer, offset: number, length: number): string {
  const raw = block.subarray(offset, offset + length);
  const end = raw.indexOf(0);
  return raw.toString('utf8', 0, end === -1 ? raw.length : end);
}

/** Parse a pax extended header body for a `path=` override (bsdtar style). */
function paxPath(body: Buffer): string | null {
  let offset = 0;
  while (offset < body.length) {
    const space = body.indexOf(0x20, offset);
    if (space === -1) break;
    const recordLength = Number.parseInt(body.toString('ascii', offset, space), 10);
    if (!Number.isSafeInteger(recordLength) || recordLength <= 0) break;
    const record = body.toString('utf8', space + 1, offset + recordLength).replace(/\n$/, '');
    if (record.startsWith('path=')) return record.slice('path='.length);
    offset += recordLength;
  }
  return null;
}

/**
 * Stream a .tar.gz, calling `onEntry` per entry with a data reader that must
 * be consumed (or drained) before the next entry. GNU longname ('L'), pax
 * ('x') and global pax ('g') headers are handled; every other typeflag
 * (hardlinks, devices, fifos…) is refused — a data backup never contains
 * them, and extracting them is how archives escape their folder.
 */
async function readTarGz(
  archivePath: string,
  onEntry: (header: TarEntryHeader, readData: () => AsyncIterable<Buffer>) => Promise<void>,
): Promise<void> {
  const gunzip = createGunzip();
  const source = createReadStream(archivePath);
  source.pipe(gunzip);
  const iterator = gunzip[Symbol.asyncIterator]() as AsyncIterator<Buffer>;
  let buffered = Buffer.alloc(0);
  let exhausted = false;

  async function fill(minimum: number): Promise<boolean> {
    while (buffered.length < minimum && !exhausted) {
      const next = await iterator.next();
      if (next.done) exhausted = true;
      else buffered = Buffer.concat([buffered, next.value]);
    }
    return buffered.length >= minimum;
  }
  async function take(count: number): Promise<Buffer> {
    if (!(await fill(count))) {
      throw new DataBackupError('corrupt archive: unexpected end of tar stream');
    }
    const chunk = buffered.subarray(0, count);
    buffered = buffered.subarray(count);
    return chunk;
  }
  async function* entryData(size: number): AsyncIterable<Buffer> {
    let remaining = size;
    while (remaining > 0) {
      const chunk = await take(Math.min(remaining, 1024 * 1024));
      remaining -= chunk.length;
      yield chunk;
    }
    const padding = (512 - (size % 512)) % 512;
    if (padding > 0) await take(padding);
  }
  async function collect(size: number, cap: number, what: string): Promise<Buffer> {
    if (size > cap) throw new DataBackupError(`corrupt archive: ${what} is implausibly large (${size} bytes)`);
    const parts: Buffer[] = [];
    for await (const chunk of entryData(size)) parts.push(chunk);
    return Buffer.concat(parts);
  }

  try {
    let pendingLongName: string | null = null;
    let pendingPaxPath: string | null = null;
    for (;;) {
      if (!(await fill(512))) break; // clean EOF at a block boundary
      const block = await take(512);
      if (block.every((byte) => byte === 0)) break; // end-of-archive marker
      const storedChecksum = parseOctal(block, 148, 8);
      let checksum = 0;
      for (let i = 0; i < 512; i += 1) checksum += i >= 148 && i < 156 ? 0x20 : block[i];
      if (checksum !== storedChecksum) {
        throw new DataBackupError('corrupt archive: tar header checksum mismatch');
      }
      const typeflag = String.fromCharCode(block[156]);
      const size = parseOctal(block, 124, 12);
      const prefix = readString(block, 345, 155);
      const rawName = readString(block, 0, 100);
      const headerName = prefix ? `${prefix}/${rawName}` : rawName;

      if (typeflag === 'L') {
        pendingLongName = (await collect(size, 1024 * 1024, 'longname entry'))
          .toString('utf8').replace(/\0.*$/, '');
        continue;
      }
      if (typeflag === 'x') {
        pendingPaxPath = paxPath(await collect(size, 1024 * 1024, 'pax header'));
        continue;
      }
      if (typeflag === 'g') {
        await collect(size, 1024 * 1024, 'global pax header');
        continue;
      }
      const path = pendingPaxPath ?? pendingLongName ?? headerName;
      pendingLongName = null;
      pendingPaxPath = null;
      const type = typeflag === '5' ? 'dir'
        : typeflag === '2' ? 'symlink'
          : typeflag === '0' || typeflag === '\0' ? 'file'
            : null;
      if (!type) {
        throw new DataBackupError(
          `unsupported archive entry type '${typeflag}' for ${path}; refusing to extract`,
        );
      }
      const header: TarEntryHeader = {
        path,
        type,
        mode: parseOctal(block, 100, 8) & 0o777,
        size: type === 'file' ? size : 0,
        linkname: readString(block, 157, 100),
      };
      let consumed = false;
      await onEntry(header, () => {
        if (consumed) throw new DataBackupError('internal: entry data read twice');
        consumed = true;
        return entryData(header.size);
      });
      if (!consumed && header.size > 0) {
        for await (const chunk of entryData(header.size)) void chunk; // drain
      } else if (!consumed && type === 'file') {
        for await (const chunk of entryData(0)) void chunk;
      }
    }
  } catch (error) {
    source.destroy();
    gunzip.destroy();
    if (error instanceof DataBackupError) throw error;
    throw new DataBackupError(
      `cannot read archive (corrupt or not a .tar.gz): ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

// ---------------------------------------------------------------------------
// Hashing helpers
// ---------------------------------------------------------------------------

async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

function timestampName(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
    + `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
}

// ---------------------------------------------------------------------------
// Backup
// ---------------------------------------------------------------------------

interface CollectedEntry {
  relativePath: string; // posix, relative to data dir; dirs end with '/'
  absolutePath: string;
  type: 'file' | 'dir' | 'symlink';
  mode: number;
  mtime: number;
  size: number;
  linkname?: string;
}

async function collectEntries(
  dataDir: string,
  exclude: Set<string>,
): Promise<CollectedEntry[]> {
  const entries: CollectedEntry[] = [];
  async function walk(dir: string, prefix: string): Promise<void> {
    const children = await readdir(dir, { withFileTypes: true });
    children.sort((a, b) => a.name.localeCompare(b.name));
    for (const child of children) {
      if (child.name.includes('\\')) {
        throw new DataBackupError(
          `file name contains a backslash and cannot be archived safely: ${join(dir, child.name)}`,
        );
      }
      const absolutePath = join(dir, child.name);
      if (exclude.has(resolve(absolutePath))) continue;
      if (child.name.startsWith(STAGING_PREFIX)) continue; // restore staging, never data
      const relativePath = prefix ? `${prefix}/${child.name}` : child.name;
      const info = await lstat(absolutePath);
      const mode = info.mode & 0o777;
      const mtime = Math.floor(info.mtimeMs / 1000);
      if (child.isSymbolicLink()) {
        entries.push({
          relativePath, absolutePath, type: 'symlink', mode, mtime, size: 0,
          linkname: await readlink(absolutePath),
        });
      } else if (child.isDirectory()) {
        entries.push({ relativePath: `${relativePath}/`, absolutePath, type: 'dir', mode, mtime, size: 0 });
        await walk(absolutePath, relativePath);
      } else if (child.isFile()) {
        entries.push({ relativePath, absolutePath, type: 'file', mode, mtime, size: info.size });
      } else {
        throw new DataBackupError(
          `unsupported file type in data directory (socket/device/fifo): ${absolutePath}`,
        );
      }
    }
  }
  await walk(dataDir, '');
  return entries;
}

export async function createDataBackup(options: CreateBackupOptions): Promise<CreateBackupResult> {
  const dataDir = resolve(options.dataDir);
  if (dirname(dataDir) === dataDir) {
    throw new DataBackupError('refusing to back up the filesystem root');
  }
  const dataInfo = await stat(dataDir).catch(() => null);
  if (!dataInfo?.isDirectory()) {
    throw new DataBackupError(`data directory does not exist or is not a directory: ${dataDir}`);
  }
  const now = options.now ?? new Date();
  let archivePath = resolve(options.out);
  const outInfo = await stat(archivePath).catch(() => null);
  if (outInfo?.isDirectory() || options.out.endsWith('/') || options.out.endsWith(sep)) {
    archivePath = join(archivePath, `openchatcut-backup-${timestampName(now)}.tar.gz`);
  }
  if (!archivePath.endsWith('.tar.gz')) archivePath = `${archivePath}.tar.gz`;
  const checksumPath = `${archivePath}.sha256`;
  await mkdir(dirname(archivePath), { recursive: true });

  const collected = await collectEntries(dataDir, new Set([archivePath, checksumPath]));
  const files: BackupFileEntry[] = [];
  for (const entry of collected) {
    if (entry.type !== 'file') continue;
    files.push({
      path: entry.relativePath,
      size: entry.size,
      sha256: await sha256File(entry.absolutePath),
    });
  }
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    createdAt: now.toISOString(),
    appVersion: options.appVersion,
    fileCount: files.length,
    totalBytes: files.reduce((sum, file) => sum + file.size, 0),
    files,
  };
  const manifestJson = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  const hashByPath = new Map(files.map((file) => [file.path, file.sha256]));

  const tarEntries: TarEntryInput[] = [{
    path: MANIFEST_ENTRY, type: 'file', mode: 0o600,
    mtime: Math.floor(now.getTime() / 1000), data: manifestJson, size: manifestJson.length,
  }];
  for (const entry of collected) {
    if (entry.type === 'file') {
      const expectedHash = hashByPath.get(entry.relativePath);
      tarEntries.push({
        path: `${DATA_PREFIX}${entry.relativePath}`,
        type: 'file',
        mode: entry.mode,
        mtime: entry.mtime,
        size: entry.size,
        // Re-hash while writing: if a file changed between the manifest pass
        // and now (live server), abort instead of shipping a torn archive
        // whose manifest disagrees with its contents.
        openData: () => {
          const hash = createHash('sha256');
          const source = createReadStream(entry.absolutePath);
          const check = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
              hash.update(chunk);
              callback(null, chunk);
            },
            flush(callback) {
              if (hash.digest('hex') !== expectedHash) {
                callback(new DataBackupError(
                  `file changed during backup, aborting (stop the server and retry): ${entry.relativePath}`,
                ));
                return;
              }
              callback();
            },
          });
          source.on('error', (error) => check.destroy(error));
          return source.pipe(check);
        },
      });
    } else if (entry.type === 'dir') {
      tarEntries.push({
        path: `${DATA_PREFIX}${entry.relativePath}`, type: 'dir',
        mode: entry.mode, mtime: entry.mtime,
      });
    } else {
      tarEntries.push({
        path: `${DATA_PREFIX}${entry.relativePath}`, type: 'symlink',
        mode: entry.mode, mtime: entry.mtime, linkname: entry.linkname,
      });
    }
  }

  // Write beside the destination, then rename: a crashed backup must never
  // leave a half-written archive at the final name looking complete.
  const tempPath = join(dirname(archivePath), `.openchatcut-backup-${process.pid}.tmp`);
  try {
    await writeTarGzFile(tempPath, tarEntries, 0o600);
    await rename(tempPath, archivePath);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => undefined);
    throw error;
  }
  await chmod(archivePath, 0o600).catch(() => undefined); // Windows: best effort
  const sha256 = await sha256File(archivePath);
  await writeFile(checksumPath, `${sha256}  ${basename(archivePath)}\n`, { mode: 0o600 });
  await chmod(checksumPath, 0o600).catch(() => undefined);
  return {
    archivePath,
    checksumPath,
    sha256,
    manifest,
    archiveBytes: (await stat(archivePath)).size,
  };
}

// ---------------------------------------------------------------------------
// Restore
// ---------------------------------------------------------------------------

function parseManifest(raw: Buffer): BackupManifest {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new DataBackupError('archive manifest.json is not valid JSON; refusing to restore');
  }
  const manifest = parsed as Partial<BackupManifest>;
  if (!manifest || typeof manifest !== 'object'
    || manifest.format !== BACKUP_FORMAT
    || typeof manifest.formatVersion !== 'number'
    || manifest.formatVersion > BACKUP_FORMAT_VERSION
    || typeof manifest.createdAt !== 'string'
    || typeof manifest.appVersion !== 'string'
    || !Array.isArray(manifest.files)) {
    throw new DataBackupError(
      'archive manifest.json is missing or not an OpenChatCut data backup; refusing to restore',
    );
  }
  for (const file of manifest.files) {
    if (!file || typeof file.path !== 'string' || typeof file.size !== 'number'
      || typeof file.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(file.sha256)) {
      throw new DataBackupError('archive manifest.json has a malformed file entry; refusing to restore');
    }
    validateEntryPath(file.path); // manifest paths obey the same rules
  }
  return manifest as BackupManifest;
}

/** Refuse when any ancestor of `target` inside `root` is a symlink. */
async function assertNoSymlinkAncestors(root: string, target: string): Promise<void> {
  const rel = relative(root, target);
  if (!rel) return;
  const segments = rel.split(sep);
  let current = root;
  for (const segment of segments.slice(0, -1)) {
    current = join(current, segment);
    const info = await lstat(current).catch(() => null);
    if (info?.isSymbolicLink()) {
      throw new DataBackupError(
        `archive entry path passes through a symlink (${relative(root, current)}), refusing to extract`,
      );
    }
  }
}

async function directoryIsEmpty(dir: string): Promise<boolean> {
  const info = await stat(dir).catch(() => null);
  if (!info) return true;
  if (!info.isDirectory()) return false;
  const children = await readdir(dir);
  return children.every((name) => name.startsWith(STAGING_PREFIX));
}

export async function restoreDataBackup(options: RestoreBackupOptions): Promise<RestoreBackupResult> {
  const archivePath = resolve(options.archivePath);
  const dataDir = resolve(options.dataDir);
  if (dirname(dataDir) === dataDir) {
    throw new DataBackupError('refusing to restore over the filesystem root');
  }
  const archiveInfo = await stat(archivePath).catch(() => null);
  if (!archiveInfo?.isFile()) {
    throw new DataBackupError(`backup archive does not exist: ${archivePath}`);
  }
  if (isInside(dataDir, archivePath)) {
    throw new DataBackupError(
      'the backup archive lives inside the data directory it would replace; move it out first',
    );
  }

  // 1. Sidecar checksum, before anything is written anywhere.
  if (!options.skipChecksum) {
    const checksumPath = `${archivePath}.sha256`;
    const sidecar = await readFile(checksumPath, 'utf8').catch(() => null);
    if (sidecar === null) {
      throw new DataBackupError(
        `checksum file not found (${checksumPath}); refusing to restore without it `
        + '(pass --skip-checksum only if you verified the archive another way)',
      );
    }
    const expected = sidecar.trim().split(/\s+/)[0]?.toLowerCase();
    if (!expected || !/^[0-9a-f]{64}$/.test(expected)) {
      throw new DataBackupError(`checksum file is malformed: ${checksumPath}`);
    }
    const actual = await sha256File(archivePath);
    if (actual !== expected) {
      throw new DataBackupError(
        'archive checksum mismatch: the backup file is corrupted or was modified; refusing to restore',
      );
    }
  }

  // 2. Non-empty target needs an explicit force, checked before extraction.
  const targetEmpty = await directoryIsEmpty(dataDir);
  if (!targetEmpty && !options.force) {
    throw new DataBackupError(
      `data directory is not empty (${dataDir}); refusing to overwrite it without --force`,
    );
  }
  const safetyDir = resolve(options.safetyBackupDir ?? dirname(archivePath));
  if (!targetEmpty && options.safetyBackup !== false && isInside(dataDir, safetyDir)) {
    throw new DataBackupError(
      'safety backup directory is inside the data directory it would be wiped from; choose another --safety-backup-dir',
    );
  }

  // 3. Extract into a staging folder inside the target (the target may be a
  //    mount point like /data whose parent is not writable, and staging on
  //    the same filesystem makes the final swap a rename, not a copy).
  await mkdir(dataDir, { recursive: true });
  const staging = await mkdtemp(join(dataDir, STAGING_PREFIX));
  const stagedData = join(staging, 'data');
  await mkdir(stagedData, { recursive: true });
  let manifest: BackupManifest | null = null;
  const extracted = new Map<string, BackupFileEntry>();
  const seenPaths = new Set<string>();
  try {
    await readTarGz(archivePath, async (header, readData) => {
      const entryPath = validateEntryPath(header.path);
      if (seenPaths.has(entryPath)) {
        throw new DataBackupError(`duplicate archive entry, refusing: ${entryPath}`);
      }
      seenPaths.add(entryPath);
      if (entryPath === MANIFEST_ENTRY) {
        if (header.type !== 'file') throw new DataBackupError('manifest.json entry is not a file');
        const parts: Buffer[] = [];
        let total = 0;
        for await (const chunk of readData()) {
          total += chunk.length;
          if (total > MAX_MANIFEST_BYTES) {
            throw new DataBackupError('manifest.json is implausibly large; refusing to restore');
          }
          parts.push(chunk);
        }
        manifest = parseManifest(Buffer.concat(parts));
        return;
      }
      if (!entryPath.startsWith(DATA_PREFIX)) {
        throw new DataBackupError(
          `unexpected archive entry outside ${DATA_PREFIX} (${entryPath}); refusing to restore`,
        );
      }
      const relativePath = entryPath.slice(DATA_PREFIX.length);
      if (!relativePath) {
        if (header.type !== 'dir') throw new DataBackupError('malformed data/ entry in archive');
        return;
      }
      const destination = join(stagedData, ...relativePath.split('/'));
      if (!isInside(stagedData, destination)) {
        throw new DataBackupError(`archive entry escapes the data directory, refusing: ${entryPath}`);
      }
      await assertNoSymlinkAncestors(stagedData, destination);
      if (header.type === 'dir') {
        await mkdir(destination, { recursive: true });
        await chmod(destination, header.mode || 0o755).catch(() => undefined);
        return;
      }
      await mkdir(dirname(destination), { recursive: true });
      if (header.type === 'symlink') {
        validateSymlinkTarget(relativePath, header.linkname, stagedData);
        await rm(destination, { recursive: true, force: true });
        await symlink(header.linkname, destination);
        return;
      }
      const hash = createHash('sha256');
      let size = 0;
      const handle = await open(destination, 'w', header.mode || 0o644);
      try {
        for await (const chunk of readData()) {
          hash.update(chunk);
          size += chunk.length;
          await handle.write(chunk);
        }
      } finally {
        await handle.close();
      }
      await chmod(destination, header.mode || 0o644).catch(() => undefined);
      extracted.set(relativePath, { path: relativePath, size, sha256: hash.digest('hex') });
    });

    // 4. Manifest must describe exactly what was extracted.
    if (!manifest) {
      throw new DataBackupError('archive has no manifest.json; refusing to restore');
    }
    const checked: BackupManifest = manifest;
    if (checked.fileCount !== checked.files.length
      || checked.totalBytes !== checked.files.reduce((sum, file) => sum + file.size, 0)) {
      throw new DataBackupError('manifest totals disagree with its file list; refusing to restore');
    }
    if (extracted.size !== checked.files.length) {
      throw new DataBackupError(
        `archive contains ${extracted.size} files but the manifest lists ${checked.files.length}; refusing to restore`,
      );
    }
    for (const file of checked.files) {
      const got = extracted.get(file.path);
      if (!got || got.size !== file.size || got.sha256 !== file.sha256) {
        throw new DataBackupError(
          `file content does not match the manifest (${file.path}); refusing to restore`,
        );
      }
    }

    // 5. Safety backup of the current contents before replacing anything.
    let safetyBackupPath: string | null = null;
    if (!targetEmpty && options.safetyBackup !== false) {
      const safety = await createDataBackup({
        dataDir,
        out: join(safetyDir, `openchatcut-pre-restore-${timestampName(new Date())}.tar.gz`),
        appVersion: options.appVersion ?? 'unknown',
      });
      safetyBackupPath = safety.archivePath;
    }

    // 6. Swap contents (never the directory itself: /data may be a mount
    //    point). Current entries move to a trash folder inside staging first,
    //    so a failure mid-swap can put them back.
    const trash = join(staging, 'replaced');
    await mkdir(trash, { recursive: true });
    const currentEntries = (await readdir(dataDir))
      .filter((name) => join(dataDir, name) !== staging);
    const movedToTrash: string[] = [];
    const movedIn: string[] = [];
    try {
      for (const name of currentEntries) {
        await rename(join(dataDir, name), join(trash, name));
        movedToTrash.push(name);
      }
      for (const name of await readdir(stagedData)) {
        await rename(join(stagedData, name), join(dataDir, name));
        movedIn.push(name);
      }
    } catch (error) {
      // Best-effort rollback: remove what came in, put back what went out.
      for (const name of movedIn) {
        await rm(join(dataDir, name), { recursive: true, force: true }).catch(() => undefined);
      }
      for (const name of movedToTrash) {
        await rename(join(trash, name), join(dataDir, name)).catch(() => undefined);
      }
      throw new DataBackupError(
        `restore failed while swapping contents (previous data put back where possible): ${
          error instanceof Error ? error.message : String(error)}`,
      );
    }
    return {
      manifest: checked,
      safetyBackupPath,
      restoredFiles: checked.fileCount,
      restoredBytes: checked.totalBytes,
    };
  } finally {
    await rm(staging, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Read just the manifest of an archive (checksum sidecar still verified by caller). */
export async function readBackupManifest(archivePath: string): Promise<BackupManifest> {
  let manifest: BackupManifest | null = null;
  await readTarGz(resolve(archivePath), async (header, readData) => {
    if (validateEntryPath(header.path) !== MANIFEST_ENTRY || manifest) return;
    const parts: Buffer[] = [];
    let total = 0;
    for await (const chunk of readData()) {
      total += chunk.length;
      if (total > MAX_MANIFEST_BYTES) throw new DataBackupError('manifest.json is implausibly large');
      parts.push(chunk);
    }
    manifest = parseManifest(Buffer.concat(parts));
  });
  if (!manifest) throw new DataBackupError('archive has no manifest.json');
  return manifest;
}
