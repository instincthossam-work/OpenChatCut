// Media ingest/import errors thrown raw (projectFile document limits,
// server/internal English, unknown Chinese) must localize at the display
// point via mediaImportErrorMessage, while already-localized t() messages
// keep their specific text and user free text passes through.
import assert from 'node:assert/strict';
import { ensureLocaleDict, setLocale, t } from '../i18n/locale';
import { EN } from '../i18n/dict/en';
import { AR } from '../i18n/dict/ar';
import { MEDIA_INGEST_ERROR_KEYS, mediaImportErrorMessage } from './mediaImportConflict';

const CJK = /[\u3400-\u9fff]/;
assert.equal(MEDIA_INGEST_ERROR_KEYS.length, 9);
for (const key of MEDIA_INGEST_ERROR_KEYS) {
  assert.ok(key in EN, `ingest error missing EN translation: ${key}`);
  assert.ok(key in AR, `ingest error missing AR translation: ${key}`);
  assert.ok(EN[key]!.trim() && !CJK.test(EN[key]!), `ingest error EN not clean: ${key}`);
  assert.ok(AR[key]!.trim() && !CJK.test(AR[key]!), `ingest error AR not clean: ${key}`);
}

const RAW = [
  '文档大小不能超过 10 MB',
  'PDF 页数不能超过 100 页',
  '文档文本不能超过 100,000 个字符',
  '一次最多读取 8 个文档',
  '文档文本总量不能超过 200,000 个字符',
  '此文件不是可读取的文档',
  '读取文档失败 (404)',
  'docx produced no readable text (images-only or malformed document)',
  'pdf produced no readable text (scanned images or malformed document)',
  '某种未知的服务器中文错误',
  'unexpected internal failure',
];

for (const locale of ['ar', 'en'] as const) {
  setLocale(locale);
  await ensureLocaleDict(locale);
  for (const raw of RAW) {
    const shown = mediaImportErrorMessage(new Error(raw));
    assert.ok(shown.trim() && !CJK.test(shown), `${locale} ingest error leaks Chinese: ${raw} -> ${shown}`);
  }
  assert.equal(mediaImportErrorMessage(new Error('读取文档失败 (404)')), t('读取文档失败 ({status})', { status: 404 }));
  assert.equal(mediaImportErrorMessage(new Error('文档大小不能超过 10 MB')), t('文档大小不能超过 10 MB'));
  // Already-localized specific messages survive instead of generic failure.
  assert.equal(mediaImportErrorMessage(new Error(t('文件过大，无法上传'))), t('文件过大，无法上传'));
  assert.equal(mediaImportErrorMessage(new Error(t('上传失败 ({status})', { status: 503 }))), t('上传失败 ({status})', { status: 503 }));
  assert.equal(mediaImportErrorMessage(new Error(t('请先创建字幕轨道'))), t('请先创建字幕轨道'));
  // User free text (Arabic filename) passes through untouched.
  assert.equal(mediaImportErrorMessage(new Error('مشروع حسام النهائي')), 'مشروع حسام النهائي');
}

// Chinese UI keeps the original Chinese text.
setLocale('zh');
await ensureLocaleDict('zh');
assert.equal(mediaImportErrorMessage(new Error('文档大小不能超过 10 MB')), '文档大小不能超过 10 MB');
assert.equal(mediaImportErrorMessage(new Error('某种未知的服务器中文错误')), '某种未知的服务器中文错误');

console.log(`mediaIngestError.verify: ${MEDIA_INGEST_ERROR_KEYS.length} ingest error keys localized EN+AR, raw/unknown errors no Chinese in ar/en, zh unchanged`);
