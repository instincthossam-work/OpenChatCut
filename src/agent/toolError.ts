// Agent tool failures are produced with Chinese templates inside the tool
// handlers (src/agent/tools/*) and shown verbatim in the chat tool row, the
// tool-failure note and the run inspector. Translate them at the display
// point — the internal/stored text stays untouched for the model and for
// programmatic matching, like displayPluginError. Known exact messages go
// through t(); an unknown message that still contains Chinese collapses to a
// generic localized failure in locales whose dictionary translates that
// generic key (ar/en, it via English fallback), while zh — where t() returns
// the Chinese key itself — keeps the original text verbatim.

type Translate = (key: string, params?: Record<string, string | number>) => string;

const GENERIC_KEY = '工具调用失败，请重试';

/** Every tool error key displayToolError can emit (dictionary keys). */
export const TOOL_ERROR_KEYS: readonly string[] = [
  "工具调用失败，请重试",
  "layout 移动整块字幕,参数例:{\"preset\":\"bottom-center\"}(3×3 锚点/top/bottom/center)或 {\"offsetXRatio\":0.1,\"offsetYRatio\":-0.05} 微调;要把多条字幕分开摆(如英文上/中文下)用 action=positions,不是 layout",
  "no source with id \"{id}\" (source_list 查 sourceId)",
  "speakerId selector 不支持:无 per-speaker 车道,请按轨/按 item 选择",
  "缺选择器:每条要带 index / sourceId / trackId / itemId / label / variant 之一定位车道,例 {\"index\":0} 或 {\"trackId\":\"A2\"} 或 {\"variant\":{\"languageCode\":\"en\"}};sourceId 用 source_list 查",
  "manual-slots 要给槽位表,例 {\"mode\":\"manual-slots\",\"slots\":[{\"id\":\"top\",\"anchor\":\"top-center\",\"offsetYRatio\":0.08},{\"id\":\"bottom\",\"anchor\":\"bottom-center\",\"offsetYRatio\":-0.08}]};再用 source_update 把车道 slotId 钉到槽位",
  "slot 非法:{slot}(需 id + 3×3 anchor)",
  "layout_policy 参数例:{\"mode\":\"auto-stack\",\"maxVisibleSources\":2}(上下堆叠)/ {\"mode\":\"single-lane\"}(同位只显一条)/ {\"mode\":\"manual-slots\",\"slots\":[…]} / {\"perSource\":{\"<sourceId>\":{\"maxLines\":2}}} / {\"layoutPolicy\":null} 清除",
  "positions 参数例(可直接照抄改数):{\"positions\":[{\"index\":0,\"anchor\":\"top-center\",\"offsetYRatio\":0.08},{\"index\":1,\"anchor\":\"bottom-center\",\"offsetYRatio\":-0.08}]}——每条 = 选择器(index/sourceId/trackId/variant…)+ anchor(3×3);同 anchor 会堆叠成一块",
  "当前没有字幕 source:先 edit_captions action=enable 开字幕(或 source_set 指定 sources),再来摆位",
  "anchor 非法:\"{anchor}\"。用 3×3 锚点:top/middle/bottom × left/center/right,如 top-center / bottom-center / middle-left",
  "source_update 参数例(可直接照抄改数):{\"updates\":[{\"index\":0,\"anchor\":\"bottom-center\",\"offsetYRatio\":-0.08},{\"trackId\":\"A2\",\"visible\":false},{\"index\":1,\"style\":{\"sizePx\":54,\"color\":\"#fff\"}}]}——每条 = 选择器 + 要改的字段(visible/anchor/offsetXRatio/offsetYRatio/slotId/style/preset/variant);sourceId 用 source_list 查",
  "当前没有字幕 source:先 edit_captions action=enable 开字幕(或 source_set 指定 sources)",
  "anchor 非法:\"{anchor}\"。用 3×3 锚点,如 top-center / bottom-center / middle-left",
  "variantKind \"{kind}\" 不支持(仅 translation)",
  "variant 切换要给翻译目标语言,例 {\"variant\":{\"variantKind\":\"translation\",\"languageCode\":\"en\"}} 或简写 {\"languageCode\":\"en\"}",
  "item {item} 上没有 \"{lang}\" 翻译变体 — 先 manage_transcript translation_ensure",
  "variant 需要 languageCode(翻译目标语言)",
  "字幕显示期间没有找到可见的视频画面，未修改字幕布局",
  "可见视频画面的几何分析不可用，未修改字幕布局",
  "缺少素材 id",
  "找不到素材 {query}",
  "素材前缀 {query} 不唯一",
  "找不到 clip {item}",
  "isolate_voice 只适用于 video/audio，当前 kind={kind}",
  "sourceAssetId 必须是 video/audio，当前 kind={kind}",
  "sourceAssetId 与目标片段来源不匹配",
  "denoisedAssetId 必须是 audio，当前 kind={kind}",
  "denoisedAssetId 不能与源素材相同",
  "unknown action {action}（用 apply、attach 或 clear）",
  "isolate_voice 需要 /media/uploads 源文件（请先 finalize/上传到媒体池）。blob: 占位预览尚不可隔离。",
  "isolate_voice 请求失败",
  "transcriptSegments \"{spec}\" 无法解析——用 read_script 输出的 [sN] 编号,如 \"3\"、\"3-5\" 或 \"2,4-6\"",
  "transcriptTrack \"{track}\" 不存在或该轨无内容",
  "找不到同时包含段 {segments} 的转写区域——先 read_script 核对 [sN] 编号",
  "找不到同时包含段 {segments} 的转写区域——先 read_script 核对 [sN] 编号,或传 transcriptTrack 缩小范围",
  "段 {segments} 在多个转写区域出现({candidates})——传 transcriptTrack 消歧,或直接给 fromFrame",
  "转写区域对应的 clip {item} 已无当前转写,请重新 read_script",
  "段 {segments} 的词已被删除或不在播放范围内,无法定位帧——read_script 核对后重试",
  "auto_reframe: 视频加载失败 ({src})",
  "auto_reframe 需要浏览器环境(视频像素采样),当前无 DOM,无法运行。",
  "找不到视频 clip {item}",
  "clip {item} 没有可采样的视频源(src 缺失)",
  "auto_reframe: 未能从 clip {item} 采到任何帧(视频可能不可读)",
  "auto_reframe 失败",
  "模型输出里没有 JSON 数组",
  "当前时间线没有已转写的视频/音频片段;请先用 transcribe_track 转写,再智能切片。",
  "unknown ratio {ratio}(可选 {options})",
  "转写内容不足以选出高光片段：模型与启发式都没有候选。请确认该片段的转写完整（可用 read_transcript 查看），或换一段口播内容更丰富的片段后再试。",
  "unknown ratio {ratio}（可选 {options}）",
  "update 需要 name / ratio / width+height / fit / hidden 至少一项",
  "unknown action {action}（可选 list/create/duplicate/switch/update/delete/insert）",
  "unknown action {action}（可选 list/add/update/remove）",
  "没有找到图形类 clip {item}（可用类型：motion-graphic/text/solid）",
  "speaker-update needs {from:\"A\", to:\"新名字\"} — from = existing speaker label, to = new name",
  "轨道「{track}」不存在",
  "timelineMd is required（传回完整编辑后的 timeline.md）",
  "render-still 请求失败: {message}",
  "无法从 URL 识别媒体类型，请传 type: video|image|audio|gif|svg|motion-graphic",
  "该地址不可下载（{message}），请换一个可直接访问的素材地址",
  "无法连接到 {url}",
  "素材库搜索失败 ({status})",
  "未配置音频素材库 API key（FREESOUND_API_KEY），可改用内置音效库或 download_media / push_asset 直接导入 URL",
  "未配置素材搜索凭据（PEXELS_API_KEY / PIXABAY_API_KEY / UNSPLASH_ACCESS_KEY / FIRECRAWL_API_KEY），可改用 download_media / push_asset 直接导入 URL",
  "生成的着色器为空",
  "着色器过长（{length} > {max}）",
  "禁止的指令：{token}",
  "着色器必须采样输入贴图 u_input",
  "转场着色器必须采样前一段 u_outgoing",
  "转场着色器必须采样后一段 u_incoming",
  "转场着色器必须用进度 u_progress（0→1）驱动混合",
  "着色器缺少 main() 入口",
  "着色器必须写出颜色（fragColor / gl_FragColor）",
  "未知的采样器（运行时只提供 u_input）：{samplers}",
  "未知的采样器（运行时只提供 u_outgoing / u_incoming）：{samplers}",
  "着色器编译失败",
  "当前环境不支持素材预览上传",
];

const PATTERNS: readonly (readonly [RegExp, string, readonly string[]])[] = [
  [/^no source with id "(.+)" \(source_list 查 sourceId\)$/, "no source with id \"{id}\" (source_list 查 sourceId)", ["id"]],
  [/^slot 非法:(.+)\(需 id \+ 3×3 anchor\)$/, "slot 非法:{slot}(需 id + 3×3 anchor)", ["slot"]],
  [/^anchor 非法:"(.+)"。用 3×3 锚点:top\/middle\/bottom × left\/center\/right,如 top-center \/ bottom-center \/ middle-left$/, "anchor 非法:\"{anchor}\"。用 3×3 锚点:top/middle/bottom × left/center/right,如 top-center / bottom-center / middle-left", ["anchor"]],
  [/^anchor 非法:"(.+)"。用 3×3 锚点,如 top-center \/ bottom-center \/ middle-left$/, "anchor 非法:\"{anchor}\"。用 3×3 锚点,如 top-center / bottom-center / middle-left", ["anchor"]],
  [/^variantKind "(.+)" 不支持\(仅 translation\)$/, "variantKind \"{kind}\" 不支持(仅 translation)", ["kind"]],
  [/^item (.+) 上没有 "(.+)" 翻译变体 — 先 manage_transcript translation_ensure$/, "item {item} 上没有 \"{lang}\" 翻译变体 — 先 manage_transcript translation_ensure", ["item", "lang"]],
  [/^找不到素材 (.+)$/, "找不到素材 {query}", ["query"]],
  [/^素材前缀 (.+) 不唯一$/, "素材前缀 {query} 不唯一", ["query"]],
  [/^找不到 clip (.+)$/, "找不到 clip {item}", ["item"]],
  [/^isolate_voice 只适用于 video\/audio，当前 kind=(.+)$/, "isolate_voice 只适用于 video/audio，当前 kind={kind}", ["kind"]],
  [/^sourceAssetId 必须是 video\/audio，当前 kind=(.+)$/, "sourceAssetId 必须是 video/audio，当前 kind={kind}", ["kind"]],
  [/^denoisedAssetId 必须是 audio，当前 kind=(.+)$/, "denoisedAssetId 必须是 audio，当前 kind={kind}", ["kind"]],
  [/^unknown action (.+)（用 apply、attach 或 clear）$/, "unknown action {action}（用 apply、attach 或 clear）", ["action"]],
  [/^transcriptSegments "(.+)" 无法解析——用 read_script 输出的 \[sN\] 编号,如 "3"、"3-5" 或 "2,4-6"$/, "transcriptSegments \"{spec}\" 无法解析——用 read_script 输出的 [sN] 编号,如 \"3\"、\"3-5\" 或 \"2,4-6\"", ["spec"]],
  [/^transcriptTrack "(.+)" 不存在或该轨无内容$/, "transcriptTrack \"{track}\" 不存在或该轨无内容", ["track"]],
  [/^找不到同时包含段 (.+) 的转写区域——先 read_script 核对 \[sN\] 编号$/, "找不到同时包含段 {segments} 的转写区域——先 read_script 核对 [sN] 编号", ["segments"]],
  [/^找不到同时包含段 (.+) 的转写区域——先 read_script 核对 \[sN\] 编号,或传 transcriptTrack 缩小范围$/, "找不到同时包含段 {segments} 的转写区域——先 read_script 核对 [sN] 编号,或传 transcriptTrack 缩小范围", ["segments"]],
  [/^段 (.+) 在多个转写区域出现\((.+)\)——传 transcriptTrack 消歧,或直接给 fromFrame$/, "段 {segments} 在多个转写区域出现({candidates})——传 transcriptTrack 消歧,或直接给 fromFrame", ["segments", "candidates"]],
  [/^转写区域对应的 clip (.+) 已无当前转写,请重新 read_script$/, "转写区域对应的 clip {item} 已无当前转写,请重新 read_script", ["item"]],
  [/^段 (.+) 的词已被删除或不在播放范围内,无法定位帧——read_script 核对后重试$/, "段 {segments} 的词已被删除或不在播放范围内,无法定位帧——read_script 核对后重试", ["segments"]],
  [/^auto_reframe: 视频加载失败 \((.+)\)$/, "auto_reframe: 视频加载失败 ({src})", ["src"]],
  [/^找不到视频 clip (.+)$/, "找不到视频 clip {item}", ["item"]],
  [/^clip (.+) 没有可采样的视频源\(src 缺失\)$/, "clip {item} 没有可采样的视频源(src 缺失)", ["item"]],
  [/^auto_reframe: 未能从 clip (.+) 采到任何帧\(视频可能不可读\)$/, "auto_reframe: 未能从 clip {item} 采到任何帧(视频可能不可读)", ["item"]],
  [/^unknown ratio (.+)\(可选 (.+)\)$/, "unknown ratio {ratio}(可选 {options})", ["ratio", "options"]],
  [/^unknown ratio (.+)（可选 (.+)）$/, "unknown ratio {ratio}（可选 {options}）", ["ratio", "options"]],
  [/^unknown action (.+)（可选 list\/create\/duplicate\/switch\/update\/delete\/insert）$/, "unknown action {action}（可选 list/create/duplicate/switch/update/delete/insert）", ["action"]],
  [/^unknown action (.+)（可选 list\/add\/update\/remove）$/, "unknown action {action}（可选 list/add/update/remove）", ["action"]],
  [/^没有找到图形类 clip (.+)（可用类型：motion-graphic\/text\/solid）$/, "没有找到图形类 clip {item}（可用类型：motion-graphic/text/solid）", ["item"]],
  [/^轨道「(.+)」不存在$/, "轨道「{track}」不存在", ["track"]],
  [/^render-still 请求失败: (.+)$/, "render-still 请求失败: {message}", ["message"]],
  [/^该地址不可下载（(.+)），请换一个可直接访问的素材地址$/, "该地址不可下载（{message}），请换一个可直接访问的素材地址", ["message"]],
  [/^无法连接到 (.+)$/, "无法连接到 {url}", ["url"]],
  [/^素材库搜索失败 \((\d+)\)$/, "素材库搜索失败 ({status})", ["status"]],
  [/^着色器过长（(\d+) > (\d+)）$/, "着色器过长（{length} > {max}）", ["length", "max"]],
  [/^禁止的指令：(.+)$/, "禁止的指令：{token}", ["token"]],
  [/^未知的采样器（运行时只提供 u_input）：(.+)$/, "未知的采样器（运行时只提供 u_input）：{samplers}", ["samplers"]],
  [/^未知的采样器（运行时只提供 u_outgoing \/ u_incoming）：(.+)$/, "未知的采样器（运行时只提供 u_outgoing / u_incoming）：{samplers}", ["samplers"]],
];

const CJK = /[\u3400-\u9fff]/;

export function displayToolError(message: string, t: Translate): string {
  for (const [pattern, key, params] of PATTERNS) {
    const match = pattern.exec(message);
    if (match) {
      const values: Record<string, string> = {};
      params.forEach((name, index) => {
        const value = match[index + 1]!;
        // Wrapper templates embed a nested failure; localize it too.
        values[name] = name === 'message' ? displayToolError(value, t) : value;
      });
      return t(key, values);
    }
  }
  const localized = t(message);
  if (localized !== message) return localized;
  if (CJK.test(message)) {
    const generic = t(GENERIC_KEY);
    if (generic !== GENERIC_KEY) return generic;
  }
  return message;
}
