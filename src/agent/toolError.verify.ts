// Agent tool failures display localized: every key the mapper can emit exists
// in EN + AR, every dynamic template maps a real-shaped message to Arabic
// (and English) with its parameters intact and no leftover Chinese template,
// exact messages localize through the dictionary, an unknown Chinese message
// collapses to the generic failure in ar/en but stays verbatim in zh, and
// English / user text passes through. Approval summaries localize their
// stored Chinese labels the same way.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { displayToolError, TOOL_ERROR_KEYS } from './toolError';
import {
  APPROVAL_DETAIL_LABELS,
  displayApprovalSummary,
  formatToolApprovalDetails,
} from './approval-details';
import { EN } from '../i18n/dict/en';
import { AR } from '../i18n/dict/ar';

const CJK = /[\u3400-\u9fff]/;
for (const key of TOOL_ERROR_KEYS) {
  assert.ok(key in EN, `tool error missing EN translation: ${key}`);
  assert.ok(key in AR, `tool error missing AR translation: ${key}`);
  assert.ok(!CJK.test(EN[key]!), `EN not clean for: ${key}`);
  assert.ok(!CJK.test(AR[key]!), `AR not clean for: ${key}`);
}
for (const label of APPROVAL_DETAIL_LABELS) {
  assert.ok(label in EN, `approval label missing EN translation: ${label}`);
  assert.ok(label in AR, `approval label missing AR translation: ${label}`);
}

const makeT = (dict: Record<string, string>) =>
  (key: string, params?: Record<string, string | number>) =>
    (dict[key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => String(params?.[name] ?? `{${name}}`));
const tAr = makeT(AR);
const tEn = makeT(EN);
const tZh = makeT({});

// [raw message as the tool produced it, expected Arabic display]
const DYNAMIC: readonly (readonly [string, string])[] = [
  ["no source with id \"cap-1\" (source_list 查 sourceId)", "لا يوجد مصدر بالمعرّف \"cap-1\" (ابحث عن sourceId عبر source_list)"],
  ["slot 非法:{\"id\":\"top\"}(需 id + 3×3 anchor)", "خانة غير صالحة: {\"id\":\"top\"} (تحتاج id + مرساة 3×3)"],
  ["anchor 非法:\"top-center\"。用 3×3 锚点:top/middle/bottom × left/center/right,如 top-center / bottom-center / middle-left", "مرساة غير صالحة: \"top-center\". استخدم مرساة 3×3: top/middle/bottom × left/center/right، مثل top-center / bottom-center / middle-left"],
  ["anchor 非法:\"top-center\"。用 3×3 锚点,如 top-center / bottom-center / middle-left", "مرساة غير صالحة: \"top-center\". استخدم مرساة 3×3، مثل top-center / bottom-center / middle-left"],
  ["variantKind \"text\" 不支持(仅 translation)", "variantKind \"text\" غير مدعوم (translation فقط)"],
  ["item clip-9 上没有 \"ar\" 翻译变体 — 先 manage_transcript translation_ensure", "العنصر clip-9 ليس له متغير ترجمة \"ar\" — شغّل manage_transcript translation_ensure أولًا"],
  ["找不到素材 interview", "لم يُعثر على الأصل interview"],
  ["素材前缀 interview 不唯一", "بادئة الأصل interview ليست فريدة"],
  ["找不到 clip clip-9", "لم يُعثر على المقطع clip-9"],
  ["isolate_voice 只适用于 video/audio，当前 kind=text", "isolate_voice ينطبق على video/audio فقط؛ النوع الحالي kind=text"],
  ["sourceAssetId 必须是 video/audio，当前 kind=text", "يجب أن يكون sourceAssetId من نوع video/audio؛ النوع الحالي kind=text"],
  ["denoisedAssetId 必须是 audio，当前 kind=text", "يجب أن يكون denoisedAssetId من نوع audio؛ النوع الحالي kind=text"],
  ["unknown action bogus（用 apply、attach 或 clear）", "إجراء غير معروف bogus (استخدم apply أو attach أو clear)"],
  ["transcriptSegments \"3-5\" 无法解析——用 read_script 输出的 [sN] 编号,如 \"3\"、\"3-5\" 或 \"2,4-6\"", "تعذّر تحليل transcriptSegments \"3-5\" — استخدم أرقام [sN] من مخرجات read_script، مثل \"3\" أو \"3-5\" أو \"2,4-6\""],
  ["transcriptTrack \"A2\" 不存在或该轨无内容", "transcriptTrack \"A2\" غير موجود أو المسار فارغ"],
  ["找不到同时包含段 3,4 的转写区域——先 read_script 核对 [sN] 编号", "لم يُعثر على منطقة تفريغ تحتوي المقاطع 3,4 معًا — تحقق من أرقام [sN] عبر read_script أولًا"],
  ["找不到同时包含段 3,4 的转写区域——先 read_script 核对 [sN] 编号,或传 transcriptTrack 缩小范围", "لم يُعثر على منطقة تفريغ تحتوي المقاطع 3,4 معًا — تحقق من أرقام [sN] عبر read_script أولًا، أو مرّر transcriptTrack لتضييق النطاق"],
  ["段 3,4 在多个转写区域出现(A1:abcd1234)——传 transcriptTrack 消歧,或直接给 fromFrame", "المقاطع 3,4 تظهر في عدة مناطق تفريغ (A1:abcd1234) — مرّر transcriptTrack لإزالة الالتباس، أو أعطِ fromFrame مباشرة"],
  ["转写区域对应的 clip clip-9 已无当前转写,请重新 read_script", "المقطع clip-9 المقابل لمنطقة التفريغ لم يعد له تفريغ حالي؛ أعد read_script"],
  ["段 3,4 的词已被删除或不在播放范围内,无法定位帧——read_script 核对后重试", "كلمات المقاطع 3,4 محذوفة أو خارج نطاق التشغيل، فلا يمكن تحديد الإطار — تحقق عبر read_script وحاول مرة أخرى"],
  ["auto_reframe: 视频加载失败 (/media/x.mp4)", "auto_reframe: فشل تحميل الفيديو (/media/x.mp4)"],
  ["找不到视频 clip clip-9", "لم يُعثر على مقطع الفيديو clip-9"],
  ["clip clip-9 没有可采样的视频源(src 缺失)", "المقطع clip-9 ليس له مصدر فيديو قابل لأخذ العينات (src مفقود)"],
  ["auto_reframe: 未能从 clip clip-9 采到任何帧(视频可能不可读)", "auto_reframe: تعذّر أخذ أي إطار من المقطع clip-9 (ربما الفيديو غير قابل للقراءة)"],
  ["unknown ratio 7:5(可选 16:9/9:16)", "نسبة غير معروفة 7:5 (المتاح: 16:9/9:16)"],
  ["unknown ratio 7:5（可选 16:9/9:16）", "نسبة غير معروفة 7:5 (المتاح: 16:9/9:16)"],
  ["unknown action bogus（可选 list/create/duplicate/switch/update/delete/insert）", "إجراء غير معروف bogus (المتاح: list/create/duplicate/switch/update/delete/insert)"],
  ["unknown action bogus（可选 list/add/update/remove）", "إجراء غير معروف bogus (المتاح: list/add/update/remove)"],
  ["没有找到图形类 clip clip-9（可用类型：motion-graphic/text/solid）", "لم يُعثر على مقطع رسومي clip-9 (الأنواع المتاحة: motion-graphic/text/solid)"],
  ["轨道「A2」不存在", "المسار «A2» غير موجود"],
  ["render-still 请求失败: 找不到素材 x", "فشل طلب render-still: لم يُعثر على الأصل x"],
  ["该地址不可下载（找不到素材 x），请换一个可直接访问的素材地址", "هذا العنوان غير قابل للتنزيل (لم يُعثر على الأصل x)؛ استخدم عنوان أصل يمكن الوصول إليه مباشرة"],
  ["无法连接到 https://example.com/a.mp4", "تعذّر الاتصال بـhttps://example.com/a.mp4"],
  ["素材库搜索失败 (503)", "فشل بحث مكتبة الأصول (503)"],
  ["着色器过长（9000 > 8000）", "المظلّل طويل جدًا (9000 > 8000)"],
  ["禁止的指令：#include", "تعليمة محظورة: #include"],
  ["未知的采样器（运行时只提供 u_input）：u_extra", "أدوات أخذ عينات غير معروفة (وقت التشغيل يوفر u_input فقط): u_extra"],
  ["未知的采样器（运行时只提供 u_outgoing / u_incoming）：u_extra", "أدوات أخذ عينات غير معروفة (وقت التشغيل يوفر u_outgoing / u_incoming فقط): u_extra"],
];
for (const [raw, expected] of DYNAMIC) {
  assert.equal(displayToolError(raw, tAr), expected, `Arabic display mismatch: ${raw}`);
  assert.ok(!CJK.test(displayToolError(raw, tEn)), `English display still Chinese: ${raw}`);
  assert.equal(displayToolError(raw, tZh), raw, `zh must stay verbatim: ${raw}`);
}

// Exact messages localize through the dictionary; zh stays verbatim.
const EXACT: readonly string[] = [
  "工具调用失败，请重试",
  "layout 移动整块字幕,参数例:{\"preset\":\"bottom-center\"}(3×3 锚点/top/bottom/center)或 {\"offsetXRatio\":0.1,\"offsetYRatio\":-0.05} 微调;要把多条字幕分开摆(如英文上/中文下)用 action=positions,不是 layout",
  "speakerId selector 不支持:无 per-speaker 车道,请按轨/按 item 选择",
  "缺选择器:每条要带 index / sourceId / trackId / itemId / label / variant 之一定位车道,例 {\"index\":0} 或 {\"trackId\":\"A2\"} 或 {\"variant\":{\"languageCode\":\"en\"}};sourceId 用 source_list 查",
  "manual-slots 要给槽位表,例 {\"mode\":\"manual-slots\",\"slots\":[{\"id\":\"top\",\"anchor\":\"top-center\",\"offsetYRatio\":0.08},{\"id\":\"bottom\",\"anchor\":\"bottom-center\",\"offsetYRatio\":-0.08}]};再用 source_update 把车道 slotId 钉到槽位",
  "layout_policy 参数例:{\"mode\":\"auto-stack\",\"maxVisibleSources\":2}(上下堆叠)/ {\"mode\":\"single-lane\"}(同位只显一条)/ {\"mode\":\"manual-slots\",\"slots\":[…]} / {\"perSource\":{\"<sourceId>\":{\"maxLines\":2}}} / {\"layoutPolicy\":null} 清除",
  "positions 参数例(可直接照抄改数):{\"positions\":[{\"index\":0,\"anchor\":\"top-center\",\"offsetYRatio\":0.08},{\"index\":1,\"anchor\":\"bottom-center\",\"offsetYRatio\":-0.08}]}——每条 = 选择器(index/sourceId/trackId/variant…)+ anchor(3×3);同 anchor 会堆叠成一块",
  "当前没有字幕 source:先 edit_captions action=enable 开字幕(或 source_set 指定 sources),再来摆位",
  "source_update 参数例(可直接照抄改数):{\"updates\":[{\"index\":0,\"anchor\":\"bottom-center\",\"offsetYRatio\":-0.08},{\"trackId\":\"A2\",\"visible\":false},{\"index\":1,\"style\":{\"sizePx\":54,\"color\":\"#fff\"}}]}——每条 = 选择器 + 要改的字段(visible/anchor/offsetXRatio/offsetYRatio/slotId/style/preset/variant);sourceId 用 source_list 查",
  "当前没有字幕 source:先 edit_captions action=enable 开字幕(或 source_set 指定 sources)",
  "variant 切换要给翻译目标语言,例 {\"variant\":{\"variantKind\":\"translation\",\"languageCode\":\"en\"}} 或简写 {\"languageCode\":\"en\"}",
  "variant 需要 languageCode(翻译目标语言)",
  "字幕显示期间没有找到可见的视频画面，未修改字幕布局",
  "可见视频画面的几何分析不可用，未修改字幕布局",
  "缺少素材 id",
  "sourceAssetId 与目标片段来源不匹配",
  "denoisedAssetId 不能与源素材相同",
  "isolate_voice 需要 /media/uploads 源文件（请先 finalize/上传到媒体池）。blob: 占位预览尚不可隔离。",
  "isolate_voice 请求失败",
  "auto_reframe 需要浏览器环境(视频像素采样),当前无 DOM,无法运行。",
  "auto_reframe 失败",
  "模型输出里没有 JSON 数组",
  "当前时间线没有已转写的视频/音频片段;请先用 transcribe_track 转写,再智能切片。",
  "转写内容不足以选出高光片段：模型与启发式都没有候选。请确认该片段的转写完整（可用 read_transcript 查看），或换一段口播内容更丰富的片段后再试。",
  "update 需要 name / ratio / width+height / fit / hidden 至少一项",
  "speaker-update needs {from:\"A\", to:\"新名字\"} — from = existing speaker label, to = new name",
  "timelineMd is required（传回完整编辑后的 timeline.md）",
  "无法从 URL 识别媒体类型，请传 type: video|image|audio|gif|svg|motion-graphic",
  "未配置音频素材库 API key（FREESOUND_API_KEY），可改用内置音效库或 download_media / push_asset 直接导入 URL",
  "未配置素材搜索凭据（PEXELS_API_KEY / PIXABAY_API_KEY / UNSPLASH_ACCESS_KEY / FIRECRAWL_API_KEY），可改用 download_media / push_asset 直接导入 URL",
  "生成的着色器为空",
  "着色器必须采样输入贴图 u_input",
  "转场着色器必须采样前一段 u_outgoing",
  "转场着色器必须采样后一段 u_incoming",
  "转场着色器必须用进度 u_progress（0→1）驱动混合",
  "着色器缺少 main() 入口",
  "着色器必须写出颜色（fragColor / gl_FragColor）",
  "着色器编译失败",
  "当前环境不支持素材预览上传",
];
for (const raw of EXACT) {
  assert.equal(displayToolError(raw, tAr), AR[raw], `Arabic exact mismatch: ${raw}`);
  assert.equal(displayToolError(raw, tEn), EN[raw], `English exact mismatch: ${raw}`);
  assert.equal(displayToolError(raw, tZh), raw, `zh exact must stay verbatim: ${raw}`);
}

// Unknown Chinese (a template this mapper does not know yet) must not leak
// into the Arabic/English chat; zh keeps it, English and user text pass.
assert.equal(displayToolError('某个还没映射的工具错误：细节', tAr), AR['工具调用失败，请重试']);
assert.equal(displayToolError('某个还没映射的工具错误：细节', tEn), EN['工具调用失败，请重试']);
assert.equal(displayToolError('某个还没映射的工具错误：细节', tZh), '某个还没映射的工具错误：细节');
assert.equal(displayToolError('bad item id', tAr), 'bad item id');
assert.equal(displayToolError('خطأ من المستخدم', tAr), 'خطأ من المستخدم');
// A user-chosen Chinese name inside a known template is data, not template:
// it survives while the surrounding copy localizes.
assert.equal(displayToolError('找不到素材 采访素材', tAr), 'لم يُعثر على الأصل 采访素材');
// Already-dictionary Chinese (server-run recovery) still localizes via t().
assert.equal(
  displayToolError('服务端任务事件已超出可恢复窗口。', tAr),
  AR['服务端任务事件已超出可恢复窗口。'],
);

// Approval summary: stored Chinese labels localize, values pass through,
// including a value that itself contains the " · " separator.
const presentation = formatToolApprovalDetails('run_code', {
  command: 'ffmpeg -i in.mp4 out.mp4',
  files: [{ path: '/tmp/采访.mp4' }],
  outputs: ['/media/uploads/a · b.mp4'],
});
const summaryAr = displayApprovalSummary(presentation.summary, tAr);
assert.ok(summaryAr.startsWith(`run_code · ${AR['命令']}=ffmpeg`), summaryAr);
assert.ok(summaryAr.includes(`${AR['输入路径']}=/tmp/采访.mp4`), summaryAr);
assert.ok(summaryAr.includes(`${AR['输出目标']}=/media/uploads/a · b.mp4`), summaryAr);
assert.equal(displayApprovalSummary(presentation.summary, tZh), presentation.summary);
assert.equal(displayApprovalSummary('edit_item', tAr), 'edit_item');

// English exact tool errors: every static English error literal produced in
// src/agent/tools must exist in EN + AR, or it shows raw English in the
// Arabic chat (displayToolError exact lookup). Concatenation fragments
// (trailing space) and single-word codes are not complete messages.
const toolsDir = join(dirname(fileURLToPath(import.meta.url)), 'tools');
const exactEnglish = new Set<string>();
const walkTools = (dir: string): void => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walkTools(path);
    else if (/\.tsx?$/.test(entry.name) && !entry.name.includes('verify')) {
      const source = readFileSync(path, 'utf8');
      for (const match of source.matchAll(/(?:error:\s*|throw new Error\()(['"`])((?:(?!\1)[\s\S])*?)\1/g)) {
        const literal = match[2]!;
        if (literal.length > 220 || literal.includes('${') || CJK.test(literal)) continue;
        if (!literal.includes(' ') || literal !== literal.trim()) continue;
        exactEnglish.add(literal);
      }
    }
  }
};
walkTools(toolsDir);
assert.ok(exactEnglish.size > 250, `exact English scan found only ${exactEnglish.size}`);
for (const key of exactEnglish) {
  assert.ok(key in EN, `English tool error missing EN entry: ${key}`);
  assert.ok(key in AR, `English tool error missing AR translation: ${key}`);
  assert.ok(AR[key]!.trim().length > 0 && AR[key] !== key, `AR not translated: ${key}`);
  assert.equal(displayToolError(key, tAr), AR[key], `Arabic exact display mismatch: ${key}`);
  assert.equal(displayToolError(key, tEn), key, `English exact must stay verbatim: ${key}`);
}

// English dynamic templates localize with parameters intact; en/zh verbatim.
const ENGLISH_DYNAMIC: readonly (readonly [string, string])[] = [
  ['unknown tool edit_thing', 'أداة غير معروفة edit_thing'],
  ['unknown action "bogus"; use list|get', 'إجراء غير معروف bogus؛ استخدم list|get'],
  ['item not found: clip-9', 'العنصر غير موجود: clip-9'],
  ['assets not found: a1, b2', 'الأصول غير موجودة: a1, b2'],
  ['no template "intro"', 'لا قالب intro'],
  ['no track "A2"', 'لا مسار A2'],
  ['ambiguous asset prefix "inter"', 'بادئة أصل ملتبسة inter'],
  ['export tool not implemented: export_thing', 'أداة export غير منفّذة: export_thing'],
  ['generation failed: query is required', 'فشل التوليد: query مطلوب'],
  ['track A2 is locked', 'المسار A2 مقفل'],
  ['clip clip-9 has no media source', 'المقطع clip-9 ليس له مصدر وسائط'],
  ['unsupported transcription provider: bogus', 'مزوّد تفريغ غير مدعوم: bogus'],
  ['clip clip-9 is text; remove_background needs a video or image clip', 'المقطع clip-9 من نوع text؛ remove_background يحتاج مقطع فيديو أو صورة'],
  ['index 9 out of range (0..3)', 'الفهرس 9 خارج النطاق (0..3)'],
  ['filters not supported on text clips', 'الفلاتر غير مدعومة على مقاطع text'],
  ['unknown effect assetId fx1', 'assetId لتأثير غير معروف fx1'],
  ['timeline not found: tl1', 'الخط الزمني غير موجود: tl1'],
  ['scenes must be an array', 'يجب أن يكون scenes مصفوفة'],
  ['sourceAssetId: unknown tool bogus', 'sourceAssetId: أداة غير معروفة bogus'],
  ['invalid JSON: query is required', 'JSON غير صالح: query مطلوب'],
  ['no translation-variant source for "ar"', 'لا مصدر متغير ترجمة لـar'],
];
for (const [raw, expected] of ENGLISH_DYNAMIC) {
  assert.equal(displayToolError(raw, tAr), expected, `Arabic dynamic mismatch: ${raw}`);
  // en/zh stay verbatim modulo quote normalization around captured values.
  assert.equal(displayToolError(raw, tEn), raw.replace(/"/g, ''), `English dynamic mismatch: ${raw}`);
  assert.equal(displayToolError(raw, tZh), raw.replace(/"/g, ''), `zh dynamic mismatch: ${raw}`);
}


// Dynamic English templates: every template literal produced in
// src/agent/tools, sampled with X for each interpolation, must localize —
// otherwise it shows raw English in the Arabic chat. Templates whose
// interpolation is a conditional fragment (sample still contains ${) are
// covered by explicit samples above; identifier-prefix wrappers whose
// Arabic value equals the key are covered by nested-message samples.
const dynamicEnglish = new Set<string>();
const walkDynamic = (dir: string): void => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walkDynamic(path);
    else if (/\.tsx?$/.test(entry.name) && !entry.name.includes('verify')) {
      const source = readFileSync(path, 'utf8');
      for (const match of source.matchAll(/(?:error:\s*|throw new Error\()(['"`])((?:(?!\1)[\s\S])*?)\1/g)) {
        const literal = match[2]!;
        if (!literal.includes('${') || literal.length > 300 || CJK.test(literal)) continue;
        dynamicEnglish.add(literal);
      }
    }
  }
};
walkDynamic(toolsDir);
assert.ok(dynamicEnglish.size > 250, `dynamic English scan found only ${dynamicEnglish.size}`);
const WRAPPER_SAMPLES = new Set(['sourceAssetId: X', 'denoisedAssetId: X', 'source_add: X', 'exec failed (HTTP X)']);
let dynamicChecked = 0;
for (const literal of dynamicEnglish) {
  const sample = literal.replace(/\$\{[^}]*\}/g, 'X');
  if (sample.includes('${') || WRAPPER_SAMPLES.has(sample)) continue;
  dynamicChecked += 1;
  assert.notEqual(displayToolError(sample, tAr), sample, `dynamic English not localized: ${literal}`);
}

console.log(
  `toolError.verify ok: ${exactEnglish.size} exact English, ${dynamicChecked}/${dynamicEnglish.size} dynamic templates scanned, ${ENGLISH_DYNAMIC.length} English dynamic,  ${TOOL_ERROR_KEYS.length} error keys, ${DYNAMIC.length} dynamic templates, ${EXACT.length} exact, ${APPROVAL_DETAIL_LABELS.length} approval labels`,
);
