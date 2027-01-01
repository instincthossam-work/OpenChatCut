// The export history stores a format per record ('video' | 'audio' |
// 'subtitles' | 'xml'). Each one needs a dictionary key, because an unmapped
// format falls through to its raw enum, which paints English ("SUBTITLES")
// inside the Arabic UI.
export const EXPORT_FORMAT_KEYS: Record<string, string> = {
  video: '视频',
  audio: '音频',
  subtitles: '字幕',
  xml: 'XML',
};

/** Every format the store documents; a new one must be added here and mapped. */
export const EXPORT_FORMATS = ['video', 'audio', 'subtitles', 'xml'] as const;

export function exportFormatLabel(format: string, t: (key: string) => string): string {
  const key = EXPORT_FORMAT_KEYS[format];
  return key ? t(key) : format.toUpperCase();
}
