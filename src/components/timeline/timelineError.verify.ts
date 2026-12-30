// Timeline/library/media failures display localized: every key the mapper
// can emit exists in EN + AR, every error template thrown by the
// isolate-voice / auto-grade server plugins, the multicam sync engine, the
// upload transport and the plugin store maps to Arabic at display time, and
// every wired display point still routes through displayTimelineError.
// Unknown Chinese collapses to the generic failure in ar/en but stays
// verbatim in zh; already-Arabic messages pass through.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { displayTimelineError, TIMELINE_ERROR_KEYS } from './timelineError';
import { EN } from '../../i18n/dict/en';
import { AR } from '../../i18n/dict/ar';

const CJK = /[\u3400-\u9fff]/;
const ARABIC = /[\u0600-\u06ff]/;
for (const key of TIMELINE_ERROR_KEYS) {
  assert.ok(key in EN, `timeline error missing EN translation: ${key}`);
  assert.ok(key in AR, `timeline error missing AR translation: ${key}`);
  assert.ok(!CJK.test(EN[key]!), `EN not clean for: ${key}`);
  assert.ok(!CJK.test(AR[key]!), `AR not clean for: ${key}`);
  assert.ok(ARABIC.test(AR[key]!), `AR has no Arabic for: ${key}`);
}

const makeT = (dict: Record<string, string>) =>
  (key: string, params?: Record<string, string | number>) =>
    (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`));
const tAr = makeT(AR);
const tEn = makeT(EN);
const tZh = makeT({});

// Scan the producing sources for every thrown/replied error template and
// require an Arabic display for a real-shaped instantiation of each.
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const files = [
  'server/plugins/isolate-voice.ts',
  'server/plugins/auto-grade.ts',
  'src/audio/isolateVoice.ts',
  'src/color/autoGrade.ts',
  'src/multicam/sync.ts',
  'src/media/upload.ts',
  'src/media/uploadTransport.ts',
  'src/plugins/store.ts',
  'src/persist/mediaCleanup.ts',
  'src/captions/srt.ts',
  'src/library/ExtensionCenter.tsx',
];
// Internal sentinels that never reach a display point (caught and branched
// on by name in upload.ts) are not user-facing templates.
const INTERNAL = new Set(['client-asr-miss', 'server-asr-miss']);

const templates = new Set<string>();
const add = (body: string) => {
  if (!/[a-zA-Z\u3400-\u9fff]{2}/.test(body)) return;
  if (INTERNAL.has(body)) return;
  // The aligned-count template interpolates the plural s itself; sampled
  // whole below in both shapes.
  if (body.includes('angle${')) return;
  templates.add(body.replace(/\\`/g, '`'));
};
for (const file of files) {
  const source = readFileSync(join(root, file), 'utf8');
  // throw new Error('...') / reject(new Error(`...`)) / lastError = new Error(...)
  for (const match of source.matchAll(/new Error\(\s*(['"`])((?:\\.|(?!\1).)*?)\1/g)) {
    add(match[2]!);
  }
  // { error: '...' } route replies (isolate-voice / auto-grade plugins).
  if (file !== 'src/multicam/sync.ts') {
    for (const match of source.matchAll(/error:\s*(['"`])((?:\\.|(?!\1).)*?)\1/g)) {
      add(match[2]!);
    }
  }
  // Multicam result messages shown in the clip context menu on failure
  // (decodeMono's internal { error } shapes are not display text).
  if (file === 'src/multicam/sync.ts') {
    for (const match of source.matchAll(/message:\s*(['"`])((?:\\.|(?!\1).)*?)\1/g)) {
      add(match[2]!);
    }
  }
}
// Templates the literal scan cannot assemble; sample them directly.
templates.add('Multicam group saved and aligned 1 angle.');
templates.add('Multicam group saved and aligned 3 angles.');
templates.add('Failed to fetch');
templates.add('spawn ffmpeg ENOENT');
templates.add('ENOENT: no such file or directory, stat \'/media/uploads/x.mp4\'');

let checked = 0;
for (const template of templates) {
  const sample = template.replace(/\$\{[^}]*\}/g, 'X');
  const shown = displayTimelineError(sample, tAr);
  assert.ok(
    ARABIC.test(shown),
    `timeline error not localized to Arabic: ${JSON.stringify(sample)} -> ${JSON.stringify(shown)}`,
  );
  checked += 1;
}
assert.ok(checked > 30, `timeline template scan checked only ${checked} templates`);

// Every wired display point still routes through the mapper.
const wired: Array<[string, number]> = [
  ['src/components/inspector/InspectorMediaControls.tsx', 1],
  ['src/components/timeline/ClipContextMenu.tsx', 2],
  ['src/components/timeline/libraryDropActions.ts', 1],
  ['src/components/timeline/useTimelineMediaActions.ts', 3],
  ['src/library/LibraryPanel.tsx', 1],
  ['src/library/ExtensionCenter.tsx', 2],
  ['src/library/SkillsTabPanel.tsx', 1],
  ['src/library/PluginExport.tsx', 1],
  ['src/media/AssetExportButton.tsx', 1],
  ['src/media/MediaCleanupDialog.tsx', 1],
  ['src/editor/useEditorAutoGrade.ts', 1],
];
for (const [file, calls] of wired) {
  const source = readFileSync(join(root, file), 'utf8');
  const found = source.split('displayTimelineError(').length - 1;
  assert.ok(found >= calls, `${file} routes ${found} errors through displayTimelineError, expected >= ${calls}`);
}

// Spot-check exact shapes, delegation, zh passthrough and already-localized
// text.
assert.equal(
  displayTimelineError('Failed to fetch', tAr),
  'تعذّر الوصول إلى الخدمة المحلية. تأكد أن خدمة OpenChatCut تعمل ثم حاول مرة أخرى.',
);
assert.equal(displayTimelineError('Failed to fetch', tEn), 'Failed to fetch');
assert.equal(
  displayTimelineError('media not found: clip.mp4', tAr),
  'لم يتم العثور على الوسائط: clip.mp4',
);
assert.equal(
  displayTimelineError('isolate-voice HTTP 503', tAr),
  'فشل عزل الصوت البشري (HTTP 503)',
);
assert.equal(
  displayTimelineError('ffmpeg exit 1: Invalid data found when processing input', tAr),
  'فشل ffmpeg (رمز الخروج 1): Invalid data found when processing input',
);
assert.equal(
  displayTimelineError('Multicam sync requires matching playback rates. Set all selected clips to 1× before retrying; mismatched: B (2×).', tAr),
  'تتطلب مزامنة الكاميرات المتعددة سرعات تشغيل متطابقة. اضبط كل المقاطع المحددة على 1× قبل المحاولة مرة أخرى؛ غير المتطابقة: B (2×).',
);
assert.equal(displayTimelineError('part 3 failed (500)', tAr), 'فشل رفع الجزء 3 (500)');
assert.equal(displayTimelineError('part 3 failed', tAr), 'فشل رفع الجزء 3');
assert.equal(
  displayTimelineError('扩展存储请求失败 (500)', tAr),
  'فشل طلب تخزين الإضافات (500)',
);
assert.equal(
  displayTimelineError('LUT「Warm」缺少 frag', tAr),
  'ينقص LUT «Warm» كود frag',
);
// Delegates: plugin / persist / export / generation shapes.
assert.ok(ARABIC.test(displayTimelineError('下载失败:HTTP 500', tAr)));
assert.ok(ARABIC.test(displayTimelineError('工程不存在或已损坏', tAr)));
assert.ok(ARABIC.test(displayTimelineError('读取导出文件失败（HTTP 500）', tAr)));
assert.ok(ARABIC.test(displayTimelineError('ffmpeg timed out after 120s', tAr)));
assert.equal(displayTimelineError('时间线操作失败：未知原因', tAr), 'فشل إجراء الخط الزمني، حاول مرة أخرى');
assert.equal(displayTimelineError('时间线操作失败：未知原因', tEn), 'Timeline operation failed, please retry');
assert.equal(displayTimelineError('时间线操作失败：未知原因', tZh), '时间线操作失败：未知原因');
assert.equal(
  displayTimelineError('المسار مقفل', tAr),
  'المسار مقفل',
);

console.log(`timelineError.verify: ${TIMELINE_ERROR_KEYS.length} keys in EN+AR, ${checked} source templates localize to Arabic, ${wired.length} display files wired`);
