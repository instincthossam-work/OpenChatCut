import { getLocale, t } from '../i18n/locale';

/** Compare user-visible filenames, not paths, before a pool import. */
export function normalizeMediaName(name: string): string {
  return name.normalize('NFKC').trim().toLocaleLowerCase();
}

export function findMediaNameConflict<T extends { id: string; name: string }>(
  assets: ReadonlyArray<T>,
  incomingName: string,
): T | undefined {
  const normalized = normalizeMediaName(incomingName);
  return assets.find((asset) => normalizeMediaName(asset.name) === normalized);
}

/** User chose “取消上传” in the shared same-name import prompt. */
export class MediaImportCancelledError extends Error {
  constructor() {
    super(t('已取消上传同名素材'));
    this.name = 'MediaImportCancelledError';
  }
}

export function isMediaImportCancelled(error: unknown): error is MediaImportCancelledError {
  return error instanceof MediaImportCancelledError;
}


/** Dictionary keys mediaImportErrorMessage can emit for raw document errors. */
export const MEDIA_INGEST_ERROR_KEYS: readonly string[] = [
  '文档大小不能超过 10 MB',
  'PDF 页数不能超过 100 页',
  '文档文本不能超过 100,000 个字符',
  '一次最多读取 8 个文档',
  '文档文本总量不能超过 200,000 个字符',
  '此文件不是可读取的文档',
  '读取文档失败 ({status})',
  'DOCX 文档没有可读文本（可能只有图片或文件损坏）',
  'PDF 文档没有可读文本（可能是扫描图片或文件损坏）',
];

// Exact messages already localized with t() where they are thrown
// (upload transport, mobile import, caption drop, directory import).
const ALREADY_LOCALIZED_KEYS: readonly string[] = [
  '已取消上传同名素材',
  '上传已取消',
  '文件过大，无法上传',
  '上传会话已失效，请重新导入',
  'HEIC 转换失败',
  '不支持的文件类型（视频 / 图片 / 音频 / GIF / SVG）',
  '监听目录中的视频尚未完成兼容性处理',
  '请先创建字幕轨道',
  '字幕文件没有可用内容',
  '无法创建字幕轨道',
];

function matchesLocalizedTemplate(key: string, message: string): boolean {
  const template = t(key);
  if (!template.includes('{')) return false;
  const pattern = template
    .split(/\{\w+\}/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('.+');
  return new RegExp(`^${pattern}$`, 'u').test(message) && !/[\u3400-\u9fff]/u.test(message);
}

/** Convert internal/server import failures into localized, user-facing status text. */
export function mediaImportErrorMessage(error: unknown): string {
  if (isMediaImportCancelled(error)) return t('已取消上传同名素材');
  const message = error instanceof Error ? error.message : String(error ?? '');
  const partFailure = message.match(/part\s+(\d+)\s+failed\s*\((\d+)\)/i);
  if (partFailure) return t('上传第 {part} 个分片失败（{status}）', { part: partFailure[1]!, status: partFailure[2]! });
  if (/upload session not found or expired/i.test(message)) return t('上传会话已失效，请重新导入');
  if (/server returned no media path/i.test(message)) return t('服务器没有返回素材保存路径，请重试');
  if (/failed to fetch|networkerror|network request failed|\bload failed\b/i.test(message)) {
    return t('网络连接失败，请检查网络后重试');
  }
  const compatibilityDetail = message.match(/^视频兼容性处理失败：(.+)$/u)?.[1]?.trim();
  if ((compatibilityDetail && !/[\u3400-\u9fff]/u.test(compatibilityDetail))
    || /video compatibility (?:check|processing) failed|media normalization failed|\bffmpeg\b|\bffprobe\b|timed out after/i.test(message)) {
    return t('视频兼容性处理失败，请重试');
  }
  const httpFailure = message.match(/\bHTTP\s+(\d{3})\b/i);
  if (httpFailure) return t('素材请求失败（{status}）', { status: httpFailure[1]! });
  // Document-read failures are thrown raw (Chinese, plus two English
  // no-text messages) by projectFile and surface in ingest toasts.
  const documentReadFailure = message.match(/^读取文档失败 \((\d+)\)$/u);
  if (documentReadFailure) return t('读取文档失败 ({status})', { status: documentReadFailure[1]! });
  if (message.startsWith('docx produced no readable text')) return t('DOCX 文档没有可读文本（可能只有图片或文件损坏）');
  if (message.startsWith('pdf produced no readable text')) return t('PDF 文档没有可读文本（可能是扫描图片或文件损坏）');
  // Dictionary-known Chinese (projectFile limits, caption-drop errors)
  // localizes through t(); in zh it falls through to the passthrough below.
  const localized = t(message);
  if (localized !== message) return localized;
  // Already-localized messages thrown via t() at the throw site must keep
  // their specific text instead of collapsing to the generic failure.
  if (ALREADY_LOCALIZED_KEYS.some((key) => t(key) === message)) return message;
  if (matchesLocalizedTemplate('上传失败 ({status})', message)
    || matchesLocalizedTemplate('视频兼容性处理失败：{error}', message)) return message;
  if (/[\u0600-\u06ff]/u.test(message)) return message;
  if (/[\u3400-\u9fff]/u.test(message)) {
    return getLocale() === 'zh' ? message : t('导入素材失败，请重试');
  }
  return t('导入素材失败，请重试');
}
