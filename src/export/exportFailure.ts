import type { SequenceGraphError } from '../editor/sequenceGraph.js';

export type ExportFailureStage =
  | 'preflight'
  | 'queue'
  | 'render'
  | 'encode'
  | 'destination'
  | 'upload'
  | 'cancel'
  | 'timeout'
  | 'cleanup';

export type ExportCleanupStatus = 'not-required' | 'succeeded' | 'failed';

/** Every export media-issue / preflight key displayExportFailureMessage can
 *  emit for the English templates built in exportMediaPlan and the server
 *  export-media-plan plugin (dictionary keys, EN + AR). */
export const EXPORT_ERROR_KEYS: readonly string[] = [
  '导出媒体不可用',
  '导出媒体预检失败（{count} 个引用）',
  'Media item {id} has no source',
  'Sequence {id} references missing timeline {timelineId}',
  'Sequence {id} has no timeline reference',
  'Captions reference missing item {id}',
  'Browser export cannot read local file source: {source}',
  'Media source resolved to HTML instead of media (HTTP {status}): {source}',
  'Media source is not readable (HTTP {status}): {source}',
  'Media source is not readable: {source}',
  'Media source exceeds the materialization limit: {source}',
  'Media source could not be materialized: {source}',
  'Blob URL is not readable by the export server: {source}',
  'Local file source is not mapped for export: {source}',
  'Media source has invalid path encoding: {source}',
  'Media upload name is unsafe: {source}',
  'Media upload is not readable: {source}',
  'Media upload could not be restored: {source}',
  'Media upload is missing: {source}',
  'Media upload resolved to HTML instead of media: {source}',
  'Restored media upload is not readable: {source}',
  'Relative media source is not mapped for export: {source}',
  'Media source escapes the public directory: {source}',
  'Public or product media source is missing or unreadable: {source}',
];

type ExportPattern = [RegExp, string, string[]];

// Nested raw detail in parentheses (fetch/fs errors) is dropped at display;
// the source itself stays so the user can find the broken reference.
const EXPORT_PATTERNS: ExportPattern[] = [
  [/^Export media preflight failed for (\d+) references?: [\s\S]+$/,
    '导出媒体预检失败（{count} 个引用）', ['count']],
  [/^Media item (.+?) has no source$/, 'Media item {id} has no source', ['id']],
  [/^Sequence (.+?) references missing timeline (.+)$/,
    'Sequence {id} references missing timeline {timelineId}', ['id', 'timelineId']],
  [/^Sequence (.+?) has no timeline reference$/, 'Sequence {id} has no timeline reference', ['id']],
  [/^Captions reference missing item (.+)$/, 'Captions reference missing item {id}', ['id']],
  [/^Browser export cannot read local file source: (.+)$/,
    'Browser export cannot read local file source: {source}', ['source']],
  [/^Media source resolved to HTML instead of media \(HTTP (.+?)\): (.+)$/,
    'Media source resolved to HTML instead of media (HTTP {status}): {source}', ['status', 'source']],
  [/^Media source is not readable \(HTTP (.+?)\): (.+)$/,
    'Media source is not readable (HTTP {status}): {source}', ['status', 'source']],
  [/^Media source is not readable: (.+?) \([\s\S]+\)$/, 'Media source is not readable: {source}', ['source']],
  [/^Media source exceeds the materialization limit: (.+)$/,
    'Media source exceeds the materialization limit: {source}', ['source']],
  [/^Media source could not be materialized: (.+?) \([\s\S]+\)$/,
    'Media source could not be materialized: {source}', ['source']],
  [/^Blob URL is not readable by the export server: (.+)$/,
    'Blob URL is not readable by the export server: {source}', ['source']],
  // The server appends long English guidance after the source; the localized
  // value carries the same guidance, so only the source is captured.
  [/^Local file source is not mapped for export: (.+?)\. This is a file path on disk[\s\S]*$/,
    'Local file source is not mapped for export: {source}', ['source']],
  [/^Media source has invalid path encoding: (.+)$/,
    'Media source has invalid path encoding: {source}', ['source']],
  [/^Media upload name is unsafe: (.+)$/, 'Media upload name is unsafe: {source}', ['source']],
  [/^Media upload is not readable: (.+)$/, 'Media upload is not readable: {source}', ['source']],
  [/^Media upload could not be restored: (.+?) \([\s\S]+\)$/,
    'Media upload could not be restored: {source}', ['source']],
  [/^Media upload is missing: (.+)$/, 'Media upload is missing: {source}', ['source']],
  [/^Media upload resolved to HTML instead of media: (.+)$/,
    'Media upload resolved to HTML instead of media: {source}', ['source']],
  [/^Restored media upload is not readable: (.+)$/,
    'Restored media upload is not readable: {source}', ['source']],
  [/^Relative media source is not mapped for export: (.+)$/,
    'Relative media source is not mapped for export: {source}', ['source']],
  [/^Media source escapes the public directory: (.+)$/,
    'Media source escapes the public directory: {source}', ['source']],
  [/^Public or product media source is missing or unreadable: (.+)$/,
    'Public or product media source is missing or unreadable: {source}', ['source']],
];

const ARABIC = /[\u0600-\u06ff]/;

/** Failure messages are stored as Chinese dictionary keys (or templates with
 * an interpolated status) and media-issue messages as English templates;
 * translate at the display point so the stored failure stays
 * locale-independent. With a generic key, unknown text collapses to it in
 * locales whose dictionary translates it (ar/en); zh keeps the original,
 * and already-Arabic text passes through. Without a generic key, unknown
 * text passes through t() as before. */
export function displayExportFailureMessage(
  message: string,
  t: (key: string, params?: Record<string, string | number>) => string,
  genericKey?: string,
): string {
  if (!message || ARABIC.test(message)) return message;
  const read = message.match(/^读取导出文件失败（HTTP (\d+)）$/);
  if (read) return t('读取导出文件失败（HTTP {status}）', { status: read[1]! });
  const exact = t(message);
  if (exact !== message) return exact;
  for (const [pattern, key, params] of EXPORT_PATTERNS) {
    const match = pattern.exec(message);
    if (match) {
      const values: Record<string, string> = {};
      params.forEach((name, index) => {
        values[name] = match[index + 1]!;
      });
      return t(key, values);
    }
  }
  if (genericKey) {
    const generic = t(genericKey);
    if (generic !== genericKey) return generic;
  }
  return message;
}

function isExportFailureStage(value: unknown): value is ExportFailureStage {
  return value === 'preflight' || value === 'queue' || value === 'render' || value === 'encode'
    || value === 'destination' || value === 'upload' || value === 'cancel'
    || value === 'timeout' || value === 'cleanup';
}

export interface ExportMediaIssue {
  code: 'missing_source' | 'missing_reference' | 'missing_sequence' | 'unreadable' | 'unsupported_source';
  source: string | null;
  owner: 'item' | 'audio' | 'effect' | 'transition' | 'caption' | 'sequence';
  timelineId?: string;
  itemId?: string;
  assetId?: string;
  field?: string;
  message: string;
}

function isExportMediaIssue(value: unknown): value is ExportMediaIssue {
  if (!value || typeof value !== 'object'
    || !('code' in value) || !('source' in value) || !('owner' in value)
    || !('message' in value)) return false;
  const validCode = value.code === 'missing_source' || value.code === 'missing_reference'
    || value.code === 'missing_sequence' || value.code === 'unreadable'
    || value.code === 'unsupported_source';
  const validOwner = value.owner === 'item' || value.owner === 'audio' || value.owner === 'effect'
    || value.owner === 'transition' || value.owner === 'caption' || value.owner === 'sequence';
  const validContext = (!('timelineId' in value) || value.timelineId === undefined || typeof value.timelineId === 'string')
    && (!('itemId' in value) || value.itemId === undefined || typeof value.itemId === 'string')
    && (!('assetId' in value) || value.assetId === undefined || typeof value.assetId === 'string')
    && (!('field' in value) || value.field === undefined || typeof value.field === 'string');
  return validCode && validOwner && validContext
    && (value.source === null || typeof value.source === 'string')
    && typeof value.message === 'string';
}

export interface ExportFailure {
  stage: ExportFailureStage;
  code: string;
  retryable: boolean;
  cleanupStatus: ExportCleanupStatus;
  targetPath: string | null;
  message: string;
  mediaIssues?: ExportMediaIssue[];
  /** Sequence-graph diagnostics are preserved for preflight UI and API clients. */
  path?: string[];
  limit?: number;
  timelineId?: string;
  itemId?: string;
  referencedTimelineId?: string;
  parentFps?: number;
  childFps?: number;
}

export class ExportFailureError extends Error {
  readonly failure: ExportFailure;

  constructor(failure: ExportFailure, options?: ErrorOptions) {
    super(failure.message, options);
    this.name = 'ExportFailureError';
    this.failure = failure;
  }
}

export function isExportFailure(value: unknown): value is ExportFailure {
  if (!value || typeof value !== 'object'
    || !('stage' in value) || !('code' in value) || !('retryable' in value)
    || !('cleanupStatus' in value) || !('targetPath' in value) || !('message' in value)) return false;
  return isExportFailureStage(value.stage)
    && typeof value.code === 'string'
    && typeof value.retryable === 'boolean'
    && (value.cleanupStatus === 'not-required' || value.cleanupStatus === 'succeeded' || value.cleanupStatus === 'failed')
    && (value.targetPath === null || typeof value.targetPath === 'string')
    && typeof value.message === 'string'
    && (!('path' in value) || value.path === undefined
      || Array.isArray(value.path) && value.path.every((part) => typeof part === 'string'))
    && (!('limit' in value) || value.limit === undefined || typeof value.limit === 'number')
    && (!('timelineId' in value) || value.timelineId === undefined || typeof value.timelineId === 'string')
    && (!('itemId' in value) || value.itemId === undefined || typeof value.itemId === 'string')
    && (!('referencedTimelineId' in value) || value.referencedTimelineId === undefined
      || typeof value.referencedTimelineId === 'string')
    && (!('parentFps' in value) || value.parentFps === undefined || typeof value.parentFps === 'number')
    && (!('childFps' in value) || value.childFps === undefined || typeof value.childFps === 'number')
    && (!('mediaIssues' in value) || value.mediaIssues === undefined
      || Array.isArray(value.mediaIssues) && value.mediaIssues.every(isExportMediaIssue));
}

export function exportFailureFrom(value: unknown): ExportFailure | null {
  if (value instanceof ExportFailureError) return value.failure;
  if (isExportFailure(value)) return value;
  if (value && typeof value === 'object' && 'failure' in value && isExportFailure(value.failure)) {
    return value.failure;
  }
  return null;
}

export function createExportFailure(
  input: Omit<ExportFailure, 'cleanupStatus' | 'targetPath'> & Partial<Pick<ExportFailure, 'cleanupStatus' | 'targetPath'>>,
): ExportFailure {
  return {
    ...input,
    cleanupStatus: input.cleanupStatus ?? 'not-required',
    targetPath: input.targetPath ?? null,
  };
}

export function createSequenceGraphExportFailure(error: SequenceGraphError): ExportFailure {
  return createExportFailure({
    stage: 'preflight',
    code: error.code,
    retryable: false,
    message: error.message,
    path: [...error.path],
    limit: error.limit,
    timelineId: error.timelineId,
    itemId: error.itemId,
    referencedTimelineId: error.referencedTimelineId,
    parentFps: error.parentFps,
    childFps: error.childFps,
  });
}

export function withExportFailureTarget(failure: ExportFailure, targetPath: string | null): ExportFailure {
  return failure.targetPath === targetPath ? failure : { ...failure, targetPath };
}
