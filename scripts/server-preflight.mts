#!/usr/bin/env node
// Server readiness preflight: validate deployment configuration without
// starting the server. Run it in the Coolify container terminal (or on the
// host with the server env loaded) before/after a deploy. See DEPLOY_AR.md.
//
//   npm run server:check [-- --json]
//
// Exit code: 0 = no errors (warnings allowed), 1 = at least one error,
// 2 = unknown argument. Secret values are never printed.
import { collectServerPreflight, type PreflightStatus } from '../server/server-preflight.ts';

const HELP = `OpenChatCut — فحص جاهزية السيرفر / server readiness preflight

الاستخدام / Usage:
  npm run server:check [-- --json]

بيفحص إعدادات النشر من غير ما يشغّل السيرفر: الربط وكلمة السر،
OPENCHATCUT_EDITOR_URL، مجلد البيانات ومساحة القرص، مكان ملف
الإعدادات، الواجهة المبنية، وffmpeg/ffprobe (ومعاهم libass لحرق
الترجمة العربية)، وحدود التزامن والتصدير، ووجود توكن MCP.
Checks the deployment config without starting the server: bind host/port
and access password, OPENCHATCUT_EDITOR_URL, data directory and disk
space, keystore location, built editor, ffmpeg/ffprobe (incl. libass
for burned Arabic captions), concurrency/export limits, MCP token.

الخيارات / Options:
  --json   اطبع النتيجة JSON بس (للسكربتات) / print JSON only (for scripts)
  --help   المساعدة دي / this help

كود الخروج / Exit code:
  0  مفيش أخطاء (التحذيرات مسموحة) / no errors (warnings allowed)
  1  فيه خطأ واحد على الأقل لازم يتصلّح / at least one error to fix
  2  خيار غير معروف / unknown argument

ملحوظة: قيم الأسرار (كلمة السر والتوكن) ما بتتطبعش أبدًا، بس وجودها.
Note: secret values (password, token) are never printed, only presence.
`;

const ICONS: Record<PreflightStatus, string> = {
  ok: '✓',
  warn: '⚠',
  error: '✗',
  info: 'ℹ',
};

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(HELP);
    return;
  }
  const unknown = args.filter((arg) => arg !== '--json');
  if (unknown.length > 0) {
    console.error(`❌ خيار غير معروف: ${unknown.join(' ')} / unknown argument`);
    console.error('الاستخدام / Usage: npm run server:check [-- --json]  (المساعدة: --help)');
    process.exit(2);
  }

  const result = await collectServerPreflight();
  if (args.includes('--json')) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log('فحص جاهزية سيرفر OpenChatCut');
    for (const entry of result.checks) {
      console.log(`${ICONS[entry.status]} ${entry.message}`);
    }
    const { ok, warn, error, info } = result.summary;
    console.log(`الملخص: ✓ ${ok} سليم · ⚠ ${warn} تحذير · ✗ ${error} خطأ · ℹ ${info} معلومة`);
    if (error > 0) {
      console.log('فيه أخطاء لازم تتصلّح قبل النشر — شوف ✗ فوق.');
    } else if (warn > 0) {
      console.log('مفيش أخطاء مانعة، بس راجع التحذيرات ⚠ فوق.');
    } else {
      console.log('كله سليم — جاهز للنشر.');
    }
  }
  if (result.summary.error > 0) process.exit(1);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`❌ فحص الجاهزية نفسه فشل: ${message}`);
  process.exit(1);
});
