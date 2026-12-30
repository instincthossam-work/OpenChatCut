// Timeline/library/media failures are produced with English (and some
// Chinese) templates inside the isolate-voice / auto-grade / render-clip
// server plugins, the multicam sync engine, the media upload transport and
// the plugin store, then shown verbatim in timeline toasts, clip-job notes,
// context menus and library/media dialogs. Translate them at the display
// point — the internal text stays untouched for programmatic matching, like
// displaySettingsError. Known exact messages and pattern keys go through
// t(); plugin/persist/export-shaped leftovers delegate to their mappers;
// an unknown message that still contains Chinese collapses to a generic
// localized failure in locales whose dictionary translates that generic
// key (ar/en/it), while zh — where t() returns the Chinese key itself —
// keeps the original text verbatim; generation-shaped English leftovers
// (ffmpeg timeouts, "{subject} failed ({status})") delegate to
// displayGenerationError last. Already-localized messages (Arabic, or text
// the throw site already ran through t()) pass through unchanged, and free
// provider/engine text (ffmpeg stderr detail) stays verbatim inside its
// localized label.
import { displayGenerationError } from '../../generate/generationError';
import { displayPluginError } from '../../plugins/pluginError';
import { displayPersistError } from '../../persist/persistError';
import { displayExportFailureMessage } from '../../export/exportFailure';

type Translate = (key: string, params?: Record<string, string | number>) => string;

const GENERIC_KEY = '时间线操作失败，请重试';
const CJK = /[\u3400-\u9fff]/;

/** Every timeline/library/media error key displayTimelineError can emit
 *  (dictionary keys). Keys already in the dictionary via the settings /
 *  generation / media-import sections are reused, not duplicated. */
export const TIMELINE_ERROR_KEYS: readonly string[] = [
  "时间线操作失败，请重试",
  // Voice isolation (Inspector + library audio-fx drop)
  "需先上传到媒体池（/media/uploads）",
  "src must be /media/uploads/<safe-name>",
  "media not found: {name}",
  "isolated audio is empty (source may have no audio track)",
  "isolate-voice failed",
  "isolate-voice HTTP {status}",
  "{command} exit {code}: {detail}",
  "ffmpeg timed out after {seconds}s",
  "spawn {command} failed ({code})",
  // Multicam sync (ClipContextMenu)
  "Select 2 or more video/audio clips first.",
  "Multicam sync only works on video or audio clips with media.",
  "referenceItemId must be one of the selected clips.",
  "Reference clip \"{name}\" has an invalid playback rate. Reset it to a finite rate and retry multicam sync.",
  "Multicam sync requires matching playback rates. Set all selected clips to {rate}× before retrying; mismatched: {list}.",
  "Could not align any follower clips (missing clock metadata, low confidence, or decode failed).",
  "Could not persist the multicam group.",
  "Multicam group saved; aligned {n} angle(s), skipped {m}.",
  "Multicam group saved; {n} angles were already aligned.",
  "Multicam group saved and aligned {n} angle(s).",
  "多机位同步失败",
  // Relink / clip export / convert (useTimelineMediaActions, AssetExportButton)
  "轨道已锁定",
  "请重新选择同类型文件",
  "重新链接文件失败",
  "导出失败",
  "转换失败",
  "MG 素材缺少动画代码",
  "素材地址无效",
  "服务器没有返回素材保存路径，请重试",
  "presigned upload returned no destination path",
  "uploaded media identity is unavailable",
  "上传第 {part} 个分片失败（{status}）",
  "上传第 {part} 个分片失败",
  "上传会话已失效，请重新导入",
  // Auto grade (useEditorAutoGrade toast)
  "auto grade analysis failed ({status})",
  "auto grade requires a local /media/uploads source",
  "media file not found",
  "media has no video stream",
  "ffmpeg signalstats returned no samples",
  // Library / media dialogs
  "SRT 文件中没有有效字幕。",
  "Registry request failed: {status}",
  "扩展存储请求失败 ({status})",
  "LUT「{name}」缺少 frag",
  "/upload/list → HTTP {status}",
  "名称不能为空",
  // Shared transport / server shapes (already in the settings dictionary)
  "Failed to fetch",
  "Load failed",
  "NetworkError when attempting to fetch resource.",
  "HTTP {status}",
  "method not allowed",
  "method not allowed — use POST",
  "body too large",
  "The operation was aborted",
  "This operation was aborted",
  "The user aborted a request.",
  "filesystem error ({code}): {detail}",
];

type Pattern = [RegExp, string, string[]];

// Ordered specific-first: compound shapes before the shorter tails they
// would otherwise be captured by (and before the generation mapper's
// generic "{subject} failed" shapes).
const PATTERNS: Pattern[] = [
  [/^media not found: (.+)$/, 'media not found: {name}', ['name']],
  [/^isolate-voice HTTP (.+)$/, 'isolate-voice HTTP {status}', ['status']],
  [/^(\S+) exit (.+?): ([\s\S]+)$/, '{command} exit {code}: {detail}', ['command', 'code', 'detail']],
  [/^spawn (\S+) (E[A-Z]+)$/, 'spawn {command} failed ({code})', ['command', 'code']],
  [/^Reference clip "(.+?)" has an invalid playback rate\. Reset it to a finite rate and retry multicam sync\.$/,
    'Reference clip "{name}" has an invalid playback rate. Reset it to a finite rate and retry multicam sync.', ['name']],
  [/^Multicam sync requires matching playback rates\. Set all selected clips to (.+?)× before retrying; mismatched: (.+)\.$/,
    'Multicam sync requires matching playback rates. Set all selected clips to {rate}× before retrying; mismatched: {list}.', ['rate', 'list']],
  [/^Multicam group saved; aligned (.+?) angle\(s\), skipped (.+)\.$/,
    'Multicam group saved; aligned {n} angle(s), skipped {m}.', ['n', 'm']],
  [/^Multicam group saved; (.+?) angles were already aligned\.$/,
    'Multicam group saved; {n} angles were already aligned.', ['n']],
  [/^Multicam group saved and aligned (.+?) angles?\.$/,
    'Multicam group saved and aligned {n} angle(s).', ['n']],
  [/^server returned no media path$/, '服务器没有返回素材保存路径，请重试', []],
  [/^part\s+(\d+)\s+failed\s*\((\d+)\)$/i, '上传第 {part} 个分片失败（{status}）', ['part', 'status']],
  [/^part\s+(\d+)\s+failed$/i, '上传第 {part} 个分片失败', ['part']],
  [/^upload session not found or expired$/i, '上传会话已失效，请重新导入', []],
  [/^auto grade analysis failed \((.+?)\)$/, 'auto grade analysis failed ({status})', ['status']],
  [/^Registry request failed: (.+)$/, 'Registry request failed: {status}', ['status']],
  [/^扩展存储请求失败 \((.+?)\)$/, '扩展存储请求失败 ({status})', ['status']],
  [/^LUT「(.+?)」缺少 frag$/, 'LUT「{name}」缺少 frag', ['name']],
  [/^\/upload\/list → HTTP (.+)$/, '/upload/list → HTTP {status}', ['status']],
  [/^HTTP (.+)$/, 'HTTP {status}', ['status']],
  // Node fs failures (server stat/read/write) surface as `EACCES: ...`.
  [/^(E[A-Z]{2,}): ([\s\S]+)$/, 'filesystem error ({code}): {detail}', ['code', 'detail']],
];

export function displayTimelineError(message: string, t: Translate): string {
  // Exact dictionary messages win over generic patterns.
  const exact = t(message);
  if (exact !== message) return exact;
  for (const [pattern, key, params] of PATTERNS) {
    const match = pattern.exec(message);
    if (match) {
      const values: Record<string, string> = {};
      params.forEach((name, index) => {
        values[name] = match[index + 1]!;
      });
      return t(key, values);
    }
  }
  // Chinese-template leftovers from the plugin validator/store, the persist
  // layer (media cleanup scan) and the export failure catalog.
  for (const delegate of [displayPluginError, displayPersistError, displayExportFailureMessage]) {
    const shown = delegate(message, t);
    if (shown !== message) return shown;
  }
  if (CJK.test(message)) {
    const generic = t(GENERIC_KEY);
    if (generic !== GENERIC_KEY) return generic;
    return message;
  }
  // ffmpeg timeouts and other generation-shaped English templates are
  // already covered by the generation mapper.
  return displayGenerationError(message, t);
}
