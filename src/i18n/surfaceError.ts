// Caption translation, scene detection, review comments and the JianYing
// draft tab were the last UI surfaces showing raw English server/engine
// errors verbatim. Translate them at the display point — internal text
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
