#!/usr/bin/env node
// Backup / restore the OpenChatCut server data directory (projects, media,
// settings.env with provider keys). See DEPLOY_AR.md for the Coolify flow.
//
//   npm run backup:data -- [--data-dir /data] [--out <file-or-dir>]
//   npm run restore:data -- <archive.tar.gz> [--data-dir /data] [--force]
//
// The archive contains settings.env, so treat it like a password file.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDataBackup, DataBackupError, restoreDataBackup,
} from '../server/data-backup.ts';

const HELP = `OpenChatCut — نسخ احتياطي واستعادة لبيانات السيرفر / server data backup & restore

الاستخدام / Usage:
  npm run backup:data -- [--data-dir <dir>] [--out <file-or-dir>]
  npm run restore:data -- <archive.tar.gz> [--data-dir <dir>] [--force]
                          [--skip-checksum] [--no-safety-backup]
                          [--safety-backup-dir <dir>]

backup:
  --data-dir <dir>   مجلد البيانات (الافتراضي: OPENCHATCUT_DATA_DIR، وعلى السيرفر /data)
                     Data directory (default: OPENCHATCUT_DATA_DIR; /data on the server)
  --out <path>       ملف الأرشيف أو مجلد يتحط فيه (الافتراضي: المجلد الحالي باسم مؤرّخ)
                     Archive file, or a directory for a timestamped archive (default: cwd)

restore:
  <archive.tar.gz>   الأرشيف المطلوب استعادته (لازم ملف .sha256 جنبه)
                     Archive to restore (its .sha256 sidecar must sit next to it)
  --data-dir <dir>   مجلد البيانات الهدف (الافتراضي: OPENCHATCUT_DATA_DIR)
                     Target data directory (default: OPENCHATCUT_DATA_DIR)
  --force            اسمح بالاستعادة فوق مجلد غير فاضي (بيتعمل نسخة أمان من الحالي الأول)
                     Allow restoring over a non-empty directory (a safety backup is taken first)
  --no-safety-backup ما تعملش نسخة أمان من البيانات الحالية قبل الاستبدال
                     Skip the safety backup of the current data
  --safety-backup-dir <dir>
                     مكان نسخة الأمان (الافتراضي: جنب الأرشيف)
                     Safety backup location (default: next to the archive)
  --skip-checksum    تخطّى فحص .sha256 (استخدمه بس لو اتأكدت من الأرشيف بطريقة تانية)
                     Skip the .sha256 check (only if you verified the archive another way)

تحذير أمني / Security warning:
  الأرشيف بيحتوي settings.env بمفاتيح المزودين — عامله معاملة ملف كلمات سر:
  ما ترفعوش على مكان عام، وما تبعتهوش لحد، وخزّنه في مكان آمن بره السيرفر.
  The archive contains settings.env with provider keys — treat it like a
  password file: never upload it publicly, never send it to anyone, and keep
  a copy somewhere safe off the server.
`;

function appVersion(): string {
  try {
    const packageJson = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'package.json');
    const parsed = JSON.parse(readFileSync(packageJson, 'utf8')) as { version?: unknown };
    return typeof parsed.version === 'string' ? parsed.version : 'unknown';
  } catch {
    return 'unknown';
  }
}

interface ParsedArgs {
  positional: string[];
  flags: Map<string, string | true>;
}

function parseArgs(argv: string[], valueFlags: Set<string>): ParsedArgs {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const [name, inline] = arg.slice(2).split('=', 2) as [string, string | undefined];
      if (valueFlags.has(name)) {
        const value = inline ?? argv[i + 1];
        if (value === undefined || value.startsWith('--')) {
          throw new DataBackupError(`--${name} needs a value / --${name} محتاج قيمة`);
        }
        flags.set(name, value);
        if (inline === undefined) i += 1;
      } else {
        flags.set(name, true);
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function dataDirFrom(flags: Map<string, string | true>): string {
  const flag = flags.get('data-dir');
  if (typeof flag === 'string') return flag;
  const env = process.env.OPENCHATCUT_DATA_DIR?.trim();
  if (env) return env;
  throw new DataBackupError(
    'no data directory: pass --data-dir <dir> or set OPENCHATCUT_DATA_DIR '
    + '/ مفيش مجلد بيانات: مرّر --data-dir أو ظبط OPENCHATCUT_DATA_DIR',
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = units[0];
  for (let i = 1; i < units.length && value >= 1024; i += 1) {
    value /= 1024;
    unit = units[i];
  }
  return `${value.toFixed(1)} ${unit}`;
}

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === '--help' || command === '-h' || command === 'help') {
    console.log(HELP);
    return;
  }
  if (rest.includes('--help') || rest.includes('-h')) {
    console.log(HELP);
    return;
  }

  if (command === 'backup') {
    const { flags } = parseArgs(rest, new Set(['data-dir', 'out']));
    const dataDir = dataDirFrom(flags);
    const outFlag = flags.get('out');
    const out = typeof outFlag === 'string' ? outFlag : process.cwd();
    const result = await createDataBackup({ dataDir, out, appVersion: appVersion() });
    console.log(`✅ النسخة الاحتياطية جاهزة / Backup created: ${result.archivePath}`);
    console.log(`   الملفات / Files: ${result.manifest.fileCount}`
      + ` · البيانات / Data: ${formatBytes(result.manifest.totalBytes)}`
      + ` · الأرشيف / Archive: ${formatBytes(result.archiveBytes)}`);
    console.log(`   SHA-256: ${result.sha256}`);
    console.log(`   ملف البصمة / Checksum file: ${result.checksumPath}`);
    console.log('⚠️  الأرشيف حساس: بيحتوي settings.env بمفاتيح المزودين. خزّنه في مكان آمن بره السيرفر وما تشاركهوش.');
    console.log('⚠️  Sensitive archive: it contains settings.env with provider keys. Store it safely off the server and never share it.');
    return;
  }

  if (command === 'restore') {
    const { positional, flags } = parseArgs(
      rest,
      new Set(['data-dir', 'safety-backup-dir']),
    );
    const [archive] = positional;
    if (!archive) {
      throw new DataBackupError(
        'restore needs an archive path / الاستعادة محتاجة مسار الأرشيف: npm run restore:data -- <archive.tar.gz>',
      );
    }
    const dataDir = dataDirFrom(flags);
    const safetyDir = flags.get('safety-backup-dir');
    const result = await restoreDataBackup({
      archivePath: archive,
      dataDir,
      force: flags.has('force'),
      skipChecksum: flags.has('skip-checksum'),
      safetyBackup: !flags.has('no-safety-backup'),
      safetyBackupDir: typeof safetyDir === 'string' ? safetyDir : undefined,
      appVersion: appVersion(),
    });
    console.log(`✅ الاستعادة خلصت / Restore complete: ${resolve(dataDir)}`);
    console.log(`   الملفات المستعادة / Files restored: ${result.restoredFiles}`
      + ` · الحجم / Size: ${formatBytes(result.restoredBytes)}`
      + ` · نسخة الأرشيف / Backup from app version: ${result.manifest.appVersion}`
      + ` (${result.manifest.createdAt})`);
    if (result.safetyBackupPath) {
      console.log(`   نسخة أمان من البيانات السابقة / Safety backup of previous data: ${result.safetyBackupPath}`);
    }
    console.log('   شغّل السيرفر من جديد عشان يقرأ البيانات المستعادة / Restart the server to pick up the restored data.');
    return;
  }

  throw new DataBackupError(`unknown command "${command}" — expected backup or restore / أمر غير معروف، المتوقع backup أو restore`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`❌ ${message}`);
  process.exit(1);
});
