// Server data backup/restore: round-trip, manifest + checksum integrity,
// refusal over a non-empty target without force, safety backup, and hostile
// archives (corrupted bytes, tampered sidecar, path traversal, absolute
// paths, escaping symlinks) all rejected before the target is touched.
// npx tsx server/data-backup.verify.ts
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createDataBackup, readBackupManifest, restoreDataBackup, writeTarGzFile,
} from './data-backup.ts';

const root = await mkdtemp(join(tmpdir(), 'openchatcut-data-backup-verify-'));
const dataDir = join(root, 'data');
const backupDir = join(root, 'backups');
await mkdir(join(dataDir, 'project-store-v1'), { recursive: true });
await mkdir(join(dataDir, 'media', 'uploads'), { recursive: true });
await mkdir(join(dataDir, 'empty-dir'), { recursive: true });
await mkdir(backupDir, { recursive: true });

const projectJson = JSON.stringify({ id: 'p1', title: 'مشروع تجريبي' });
await writeFile(join(dataDir, 'project-store-v1', 'projects.json'), projectJson);
await writeFile(join(dataDir, 'settings.env'), 'LLM_ANTHROPIC_API_KEY=test-only\n', { mode: 0o600 });
const binary = Buffer.alloc(300_000);
for (let i = 0; i < binary.length; i += 1) binary[i] = i % 251;
await writeFile(join(dataDir, 'media', 'uploads', 'clip.bin'), binary);
await writeFile(join(dataDir, 'ملف عربي.txt'), 'محتوى عربي');
let symlinkMade = true;
try {
  await symlink('projects.json', join(dataDir, 'project-store-v1', 'link.json'));
} catch {
  symlinkMade = false; // Windows without developer mode: skip symlink checks
}

// --- backup ---------------------------------------------------------------
const backup = await createDataBackup({
  dataDir, out: backupDir, appVersion: '9.9.9-test',
});
assert.match(backup.archivePath, /openchatcut-backup-\d{8}-\d{6}\.tar\.gz$/);
assert.equal(backup.manifest.appVersion, '9.9.9-test');
assert.equal(backup.manifest.fileCount, 4, 'four files in the manifest');
assert.ok(backup.manifest.totalBytes > binary.length);
const sidecar = await readFile(backup.checksumPath, 'utf8');
assert.ok(sidecar.startsWith(`${backup.sha256}  `), 'sidecar carries the archive sha256');
const archiveHash = createHash('sha256')
  .update(await readFile(backup.archivePath)).digest('hex');
assert.equal(archiveHash, backup.sha256, 'printed sha256 matches the archive bytes');
if (process.platform !== 'win32') {
  assert.equal((await stat(backup.archivePath)).mode & 0o777, 0o600,
    'archive is owner-only (it contains settings.env)');
  assert.equal((await stat(backup.checksumPath)).mode & 0o777, 0o600);
}
const manifestFromArchive = await readBackupManifest(backup.archivePath);
assert.deepEqual(manifestFromArchive, backup.manifest, 'manifest.json inside the archive');
assert.ok(
  backup.manifest.files.some((file) => file.path === 'settings.env'),
  'settings.env is included (complete copy, nothing silently dropped)',
);

// --- restore over non-empty without force: refused, target untouched ------
await writeFile(join(dataDir, 'project-store-v1', 'projects.json'), '{"id":"changed"}');
await rm(join(dataDir, 'media', 'uploads', 'clip.bin'));
await assert.rejects(
  restoreDataBackup({ archivePath: backup.archivePath, dataDir }),
  /not empty.*--force/s,
  'restore over non-empty data without force is refused',
);
assert.equal(
  await readFile(join(dataDir, 'project-store-v1', 'projects.json'), 'utf8'),
  '{"id":"changed"}',
  'refused restore left the target untouched',
);

// --- restore with force: content returns, safety backup taken -------------
const restored = await restoreDataBackup({
  archivePath: backup.archivePath, dataDir, force: true, appVersion: '9.9.9-test',
});
assert.equal(restored.restoredFiles, 4);
assert.ok(restored.safetyBackupPath, 'safety backup of previous data was taken');
assert.equal(
  await readFile(join(dataDir, 'project-store-v1', 'projects.json'), 'utf8'),
  projectJson,
  'changed file restored to the backed-up content',
);
assert.deepEqual(
  await readFile(join(dataDir, 'media', 'uploads', 'clip.bin')),
  binary,
  'deleted binary file restored byte-identical',
);
assert.equal(await readFile(join(dataDir, 'ملف عربي.txt'), 'utf8'), 'محتوى عربي');
assert.ok((await stat(join(dataDir, 'empty-dir'))).isDirectory(), 'empty dirs survive');
if (symlinkMade) {
  assert.equal(
    await readFile(join(dataDir, 'project-store-v1', 'link.json'), 'utf8'),
    projectJson,
    'contained symlink restored and resolves inside the data dir',
  );
}
const safetyManifest = await readBackupManifest(restored.safetyBackupPath as string);
assert.ok(
  safetyManifest.files.some((file) => file.path === 'project-store-v1/projects.json'),
  'safety backup captured the pre-restore contents',
);
assert.deepEqual(
  (await readdir(dataDir)).filter((name) => name.startsWith('.openchatcut-restore-staging-')),
  [],
  'no staging folder left behind',
);

// --- restore into a fresh empty directory ---------------------------------
const freshDir = join(root, 'fresh');
const fresh = await restoreDataBackup({ archivePath: backup.archivePath, dataDir: freshDir });
assert.equal(fresh.safetyBackupPath, null, 'no safety backup needed for an empty target');
assert.equal(
  await readFile(join(freshDir, 'settings.env'), 'utf8'),
  'LLM_ANTHROPIC_API_KEY=test-only\n',
);

// --- corrupted archive: checksum refuses before any write ------------------
const corruptPath = join(backupDir, 'corrupt.tar.gz');
const corruptBytes = Buffer.from(await readFile(backup.archivePath));
corruptBytes[Math.floor(corruptBytes.length / 2)] ^= 0xff;
await writeFile(corruptPath, corruptBytes);
await writeFile(`${corruptPath}.sha256`, await readFile(backup.checksumPath));
const corruptTarget = join(root, 'corrupt-target');
await assert.rejects(
  restoreDataBackup({ archivePath: corruptPath, dataDir: corruptTarget }),
  /checksum mismatch/,
  'corrupted archive refused by the sidecar checksum',
);
assert.deepEqual(await readdir(corruptTarget).catch(() => []), [],
  'corrupted archive wrote nothing');

// --- missing sidecar: refused unless explicitly skipped --------------------
const noSidecarPath = join(backupDir, 'no-sidecar.tar.gz');
await writeFile(noSidecarPath, await readFile(backup.archivePath));
await assert.rejects(
  restoreDataBackup({ archivePath: noSidecarPath, dataDir: join(root, 'no-sidecar-target') }),
  /checksum file not found/,
);
const skipped = await restoreDataBackup({
  archivePath: noSidecarPath, dataDir: join(root, 'skip-target'), skipChecksum: true,
});
assert.equal(skipped.restoredFiles, 4, 'explicit --skip-checksum restores a valid archive');

// --- hostile archives: traversal / absolute / escaping symlink -------------
async function hostileArchive(name: string, entries: Parameters<typeof writeTarGzFile>[1]) {
  const path = join(backupDir, name);
  await writeTarGzFile(path, entries);
  const hash = createHash('sha256').update(await readFile(path)).digest('hex');
  await writeFile(`${path}.sha256`, `${hash}  ${name}\n`);
  return path;
}
const emptyManifest = Buffer.from(JSON.stringify({
  format: 'openchatcut-data-backup', formatVersion: 1,
  createdAt: new Date().toISOString(), appVersion: 'hostile',
  fileCount: 0, totalBytes: 0, files: [],
}));
const manifestEntry = {
  path: 'manifest.json', type: 'file' as const, data: emptyManifest, size: emptyManifest.length,
};

const traversal = await hostileArchive('traversal.tar.gz', [
  manifestEntry,
  { path: 'data/../evil.txt', type: 'file', data: Buffer.from('evil'), size: 4 },
]);
await assert.rejects(
  restoreDataBackup({ archivePath: traversal, dataDir: join(root, 'traversal-target') }),
  /escapes the data directory/,
  'path traversal entry refused',
);
assert.equal(await stat(join(root, 'evil.txt')).catch(() => null), null,
  'traversal entry never landed outside the target');

const absolute = await hostileArchive('absolute.tar.gz', [
  manifestEntry,
  { path: '/tmp/evil.txt', type: 'file', data: Buffer.from('evil'), size: 4 },
]);
await assert.rejects(
  restoreDataBackup({ archivePath: absolute, dataDir: join(root, 'absolute-target') }),
  /absolute|outside data\//,
  'absolute path entry refused',
);

if (symlinkMade) {
  const escaping = await hostileArchive('escaping-symlink.tar.gz', [
    manifestEntry,
    { path: 'data/link', type: 'symlink', linkname: '../../etc' },
  ]);
  await assert.rejects(
    restoreDataBackup({ archivePath: escaping, dataDir: join(root, 'symlink-target') }),
    /outside the data directory|unsafe target/,
    'escaping symlink refused',
  );
}

// --- archive inside the target: refused ------------------------------------
const insidePath = join(dataDir, 'inside.tar.gz');
await writeFile(insidePath, await readFile(backup.archivePath));
await writeFile(`${insidePath}.sha256`, await readFile(backup.checksumPath));
await assert.rejects(
  restoreDataBackup({ archivePath: insidePath, dataDir, force: true }),
  /inside the data directory/,
);
await rm(insidePath);
await rm(`${insidePath}.sha256`);

// --- backup into the data dir excludes itself ------------------------------
const selfBackup = await createDataBackup({
  dataDir, out: join(dataDir, 'self.tar.gz'), appVersion: '9.9.9-test',
});
assert.ok(
  !selfBackup.manifest.files.some((file) => file.path === 'self.tar.gz'),
  'archive written inside the data dir excludes itself',
);

await chmod(root, 0o755).catch(() => undefined);
await rm(root, { recursive: true, force: true });
console.log('data backup/restore: OK');
