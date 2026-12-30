// Caption translation, scene detection, review comments, the JianYing
// draft tab, the editor error boundary, music analysis, caption presets,
// design-recipe transfer, template compile overlays, script-to-video,
// motion tracking, background removal, generation activity, transcript,
// preview-proxy and chat-import errors were UI surfaces showing raw
// English/Chinese server/engine errors verbatim. Translate them at the
// display point — internal text
// stays untouched for programmatic matching, like displayTimelineError.
// Known exact messages and pattern keys go through t(); timeline-shaped
// leftovers delegate to displayTimelineError (which itself delegates to
// plugin/persist/export/generation) and settings-shaped ones to
// displaySettingsError. An unknown message collapses to the caller's
// generic failure key when one is given (and the dictionary translates
// it, i.e. ar/en/it); zh keeps the original text, and already-Arabic or
// already-localized messages pass through unchanged. Without a generic
// key (JianYing warnings, where free capcut-cli detail is useful) unknown
// text stays verbatim.
import { displayTimelineError } from '../components/timeline/timelineError';
import { displaySettingsError } from '../components/settings/settingsError';

type Translate = (key: string, params?: Record<string, string | number>) => string;

const ARABIC = /[\u0600-\u06ff]/;

/** Every surface error key displaySurfaceError can emit (dictionary keys).
 *  Keys already in the dictionary via the timeline section are reused. */
export const SURFACE_ERROR_KEYS: readonly string[] = [
  // Caption translation (src/captions/translate.ts)
  'translation did not return a list',
  // Scene detection (src/scene-detection/jobs.ts + server plugin)
  'scene detection request failed ({status})',
  'ffprobe duration failed',
  'no frame extracted',
  'timeMs must be a non-negative number',
  'scene detection job not found: {id}',
  'unsupported scene detection route',
  'src must be /media/uploads/<safe-name>',
  'media not found: {name}',
  // JianYing draft export (server/external-agent/jianying-export.ts)
  'timeline has no video clips to export',
  'media files not found locally: {list}',
  'invalid draft name',
  'capcut-cli init failed',
  '{label}: in-point is past the end of the file',
  '{label}: runs {seconds} s past the end of the file; cut at its end',
  'audio not found locally: {src}',
  'import-srt: {detail}',
  'invalid editor bridge credential',
  'editor bridge writes require JSON',
  // Generic detail / fallbacks for the surfaces below
  '请重试',
  '编辑器加载失败，请重新加载或返回工程列表。',
  '编辑器模块加载失败，请重新加载。',
  '运动跟踪失败，请重试。',
  '模板编译错误',
  '时间线准备失败，请重试。',
  // Music analysis (src/audio/intelligence/jobs.ts + analysis/audioDecode)
  'Install rhythm-lite and music-semantics-lite before music analysis',
  'Music analysis supports audio and video assets only',
  'Music analysis requires a ready media source',
  'Music analysis aborted',
  'Music analysis failed',
  'Music analysis timed out after {ms} ms',
  'Decoded media contains no audio samples',
  'Decoded audio contains no samples',
  'Web Audio decoding is unavailable in this browser',
  'Unable to read audio duration metadata',
  'audio metadata timed out',
  'audio decoding timed out',
  'Audio source URL is empty',
  // Background removal (src/background-removal/*)
  'MediaPipe selfie segmenter is unavailable',
  '2D canvas unavailable',
  'could not read image (HTTP {status})',
  'segmentation failed for this image',
  'PNG encoding failed',
  'source has no video track',
  'this browser cannot encode VP9/VP8 WebM',
  'cannot convert this video',
  'encoder produced no output',
  'background removal supports video and image media, not {kind}',
  'media has no source file',
  // Preview proxy (src/media/previewMedia.ts)
  'preview proxy request failed ({status})',
  'preview media failed to play',
];

type Pattern = [RegExp, string, string[]];

const PATTERNS: Pattern[] = [
  [/^scene detection request failed \((.+?)\)$/, 'scene detection request failed ({status})', ['status']],
  [/^scene detection job not found: (.+)$/, 'scene detection job not found: {id}', ['id']],
  [/^media files not found locally: (.+)$/, 'media files not found locally: {list}', ['list']],
  [/^(.+): in-point is past the end of the file$/, '{label}: in-point is past the end of the file', ['label']],
  [/^(.+): runs (.+?) s past the end of the file; cut at its end$/,
    '{label}: runs {seconds} s past the end of the file; cut at its end', ['label', 'seconds']],
  [/^audio not found locally: (.+)$/, 'audio not found locally: {src}', ['src']],
  // Editor chunk load failures (browser wording varies; detail is a URL).
  [/^(?:Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed)\b[\s\S]*$/,
    '编辑器模块加载失败，请重新加载。', []],
  [/^Loading chunk [\s\S]+ failed\.?$/, '编辑器模块加载失败，请重新加载。', []],
  [/^Music analysis timed out after (.+?) ms$/, 'Music analysis timed out after {ms} ms', ['ms']],
  [/^could not read image \(HTTP (.+?)\)$/, 'could not read image (HTTP {status})', ['status']],
  // Converter reasons are raw English library detail; drop them at display.
  [/^cannot convert this video \([\s\S]+\)$/, 'cannot convert this video', []],
  [/^background removal supports video and image media, not (.+)$/,
    'background removal supports video and image media, not {kind}', ['kind']],
  [/^preview proxy request failed \((.+?)\)$/, 'preview proxy request failed ({status})', ['status']],
];

export function displaySurfaceError(message: string, t: Translate, genericKey?: string): string {
  if (!message || ARABIC.test(message)) return message;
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
  // import-srt wraps a nested failure; translate the inner text too.
  const importSrt = /^import-srt: ([\s\S]+)$/.exec(message);
  if (importSrt) {
    return t('import-srt: {detail}', { detail: displaySurfaceError(importSrt[1]!, t) });
  }
  for (const delegate of [displayTimelineError, displaySettingsError]) {
    const shown = delegate(message, t);
    if (shown !== message) return shown;
  }
  if (genericKey) {
    const generic = t(genericKey);
    if (generic !== genericKey) return generic;
  }
  return message;
}
