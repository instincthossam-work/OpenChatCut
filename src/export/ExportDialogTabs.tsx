import { isolateLtr } from '../i18n/bidi';
import type { ProjectDoc, TimelineState } from '../editor/types';
import { trackAlias } from '../editor/types';
import { Icon } from '../components/icons';
import { formatLocaleDateTime, getLocale, useT } from '../i18n/locale';
import { tCount } from '../i18n/count';
import { joinList } from '../i18n/listJoin';
import { displaySurfaceError } from '../i18n/surfaceError';
import { displayExportFailureMessage } from './exportFailure';
import { jianyingDraftPayload } from './jianyingDraftRequest';
import {
  MAX_VIDEO_BITRATE_MBPS,
  MIN_VIDEO_BITRATE_MBPS,
} from './bitrate';
import { ExportBitrateControl } from './ExportBitrateControl';
import { ExportQaCard, InfoCard, Row, Segmented } from './ExportDialogParts';
import {
  EXPORT_FPS,
  EXPORT_RESOLUTION_OPTIONS,
  type ExportSubtitleSettings,
  type ExportVideoSettings,
} from './useExportDialogModel';
import type { ExportQaUiState, ExportTab } from './useExportWorkflow';
import { fcpxmlBackgroundFillCount } from './fcpxml';
import {
  jianyingDraftTarget,
  jianyingStoreHint,
  loadJianYingDraftPreference,
  saveJianYingDraftPreference,
  type JianYingDraftStore,
} from './jianyingDraftPreference';
import { useState } from 'react';
import {
  PLATFORM_PRESETS,
  applyPlatformPreset,
  assessPlatformPreset,
  platformPresetById,
} from './platformPresets';
import {
  GENERIC_PLATFORM_SELECTION,
  loadPlatformSelection,
  savePlatformSelection,
} from './platformSelection';
import {
  batchExportProgress,
  quickBatchSelection,
  retryableBatchPresetIds,
  toggleBatchSelection,
  type BatchQuickSelection,
  type BatchExportItem,
  type BatchExportItemStatus,
} from './platformBatchExport';
import {
  loadPlatformBatchSelection,
  savePlatformBatchSelection,
} from './platformBatchSelection';
import { platformCoverPlan } from './platformCover';
import {
  downloadPlatformCover,
  downloadPlatformCoversBatch,
} from './platformCoverDownload';
import { platformBatchAssetsPlan } from './platformBatchAssets';
import { buildPublishCaptionText, platformPublishPack } from './platformPublishPack';
import { buildBatchPublishPack } from './platformBatchPublishPack';
import { buildBatchManifest } from './platformBatchManifest';
import { assessPlatformPublishLimits } from './platformPublishLimits';
import { assessPlatformPublishReadiness } from './platformPublishReadiness';
import { assessPlatformBatchReadiness } from './platformBatchReadiness';
import {
  batchEstimateSizeLabels,
  estimatePlatformBatchSize,
  formatEstimatedBytes,
} from './platformBatchEstimate';
import {
  PUBLISH_DESCRIPTION_MAX,
  PUBLISH_HASHTAGS_MAX,
  PUBLISH_PINNED_COMMENT_MAX,
  PUBLISH_TITLE_MAX,
  loadPlatformPublishMeta,
  savePlatformPublishMeta,
  type PlatformPublishMeta,
} from './platformPublishMeta';
import { downloadBlob } from './exportFiles';
import { captionPages, captionsToSrt } from '../captions/exportCaptions';
import { platformSubtitlesPlan } from './platformSubtitles';
import { buildYoutubeChapters } from './platformChapters';

/** The local server this page exports through runs on the same machine, so the
 * browser's OS is the one whose draft store the export writes to. */
const windowsHost = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);

const resolutionLabel = (value: string): string => value === '4k' ? '4K' : value;
const clampBitrate = (value: number): number => Math.max(
  MIN_VIDEO_BITRATE_MBPS,
  Math.min(MAX_VIDEO_BITRATE_MBPS, value),
);

/** Copy text, honestly: async clipboard first, then the legacy
 * execCommand path for non-secure contexts (plain http / file:// on
 * Windows, where navigator.clipboard is absent). True only when a path
 * actually copied. */
async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path below.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

interface VideoSettingsProps {
  video: ExportVideoSettings;
  canvas: { width: number; height: number; durationSeconds: number };
  busy: boolean;
  qualityMode: 'balanced' | 'master';
  setQualityMode: (mode: 'balanced' | 'master') => void;
  /** Cover download inputs: plain export base, timeline, current frame. */
  base: string;
  state: TimelineState;
  project: ProjectDoc;
  /** Publish meta is stored per project, keyed by this id. */
  projectId: string;
  getPlayhead?: () => number;
  /** Caption track behind the publish-flow SRT download. */
  subtitles: ExportSubtitleSettings;
  /** Batch multi-platform export queue (workflow-owned, runs sequentially). */
  batchQueue: readonly BatchExportItem[];
  batchRunning: boolean;
  /** When the finished batch summary was last saved (epoch ms); null
   * when unknown, and then no time line is shown. */
  batchSavedAt: number | null;
  onRunBatch: (
    selectedPresetIds: readonly string[],
    options?: { retry?: boolean },
  ) => Promise<void>;
  onCancelBatch: () => void;
  onClearBatchSummary: () => void;
}

const BATCH_STATUS_LABELS: Record<BatchExportItemStatus, string> = {
  pending: '等待渲染',
  running: '正在渲染',
  done: '导出完成',
  failed: '导出失败',
  cancelled: '已取消',
};

function VideoSettings({ video, canvas, busy, qualityMode, setQualityMode, base, state, project, projectId, getPlayhead, subtitles, batchQueue, batchRunning, batchSavedAt, onRunBatch, onCancelBatch, onClearBatchSummary }: VideoSettingsProps) {
  const t = useT();
  // Shared platform selection with the preview safe-zone picker: storage holds
  // 'generic' or a preset id; this dialog's none-option is labelled 'custom'.
  // The dialog remounts on every open, so the persisted choice (whose settings
  // useExportDialogModel already seeded) is what shows here.
  const [presetId, setPresetId] = useState<string>(() => {
    const selection = loadPlatformSelection();
    return selection === GENERIC_PLATFORM_SELECTION ? 'custom' : selection;
  });
  // Publish meta follows the chosen platform: each known preset keeps
  // its own title/description/hashtags variant in this project, and
  // 'custom' edits the shared text. metaPlatform is its own state,
  // updated only in choosePreset — a manual tweak flipping presetId to
  // 'custom' must not swap the visible text mid-edit.
  const [metaPlatform, setMetaPlatform] = useState<string>(() => {
    const selection = loadPlatformSelection();
    return selection === GENERIC_PLATFORM_SELECTION ? 'custom' : selection;
  });
  const [publishMeta, setPublishMeta] = useState<PlatformPublishMeta>(
    () => loadPlatformPublishMeta(projectId, metaPlatform),
  );
  const [publishCopyState, setPublishCopyState] = useState<'' | 'copied' | 'failed'>('');
  const [pinnedCopyState, setPinnedCopyState] = useState<'' | 'copied' | 'failed'>('');
  const [chaptersCopyState, setChaptersCopyState] = useState<'' | 'copied' | 'failed'>('');
  const updatePublishMeta = (patch: Partial<PlatformPublishMeta>) => {
    const next = { ...publishMeta, ...patch };
    setPublishMeta(next);
    savePlatformPublishMeta(next, projectId, metaPlatform);
    setPublishCopyState('');
    setPinnedCopyState('');
  };
  const preset = platformPresetById(presetId);
  const presetIssues = preset ? assessPlatformPreset(preset, canvas) : [];
  // Batch selection persists per project across dialog opens: a saved
  // selection (even a deliberately empty one) wins; only when nothing
  // was ever saved for this project does it start from the single-export
  // preset (if any), so the common case is one extra tick, not building
  // the list from scratch.
  const [batchSelected, setBatchSelected] = useState<string[]>(
    () => loadPlatformBatchSelection(projectId)
      ?? (presetId === 'custom' ? [] : [presetId]),
  );
  const toggleBatch = (id: string) => {
    const next = toggleBatchSelection(batchSelected, id);
    setBatchSelected(next);
    savePlatformBatchSelection(next, projectId);
  };
  // One-click selections (all / none / vertical 9:16 only) go through
  // the same state + per-project persistence as individual ticks.
  const applyQuickBatchSelection = (mode: BatchQuickSelection) => {
    const next = quickBatchSelection(mode);
    setBatchSelected(next);
    savePlatformBatchSelection(next, projectId);
  };
  const verticalBatchIds = quickBatchSelection('vertical');
  const batchIsVerticalOnly = batchSelected.length === verticalBatchIds.length
    && verticalBatchIds.every((id) => batchSelected.includes(id));
  const batchProgress = batchExportProgress(batchQueue);
  // Platforms that failed or were cancelled in the last batch, offered
  // for a retry run of just those instead of the whole selection.
  const retryIds = retryableBatchPresetIds(batchQueue);
  const choosePreset = (id: string) => {
    setPresetId(id);
    // Reload that platform's variant (shared text as the starting point
    // when it has none yet, so the first edit seeds from shared).
    setMetaPlatform(id);
    setPublishMeta(loadPlatformPublishMeta(projectId, id));
    setPublishCopyState('');
    setPinnedCopyState('');
    setChaptersCopyState('');
    const next = platformPresetById(id);
    savePlatformSelection(next ? next.id : GENERIC_PLATFORM_SELECTION);
    if (!next) return;
    const settings = applyPlatformPreset(next);
    video.setCodec(settings.codec);
    video.setResolution(settings.resolution);
    video.setFps(settings.fps);
    video.setBitrateMode(settings.bitrateMode);
    video.setCustomBitrateMbps(settings.customBitrateMbps);
  };
  // Any manual tweak after picking a preset means the settings are custom
  // again — everywhere: the shared selection returns to generic, so the
  // preview safe zone clears too and reopening this dialog does not silently
  // re-apply the preset over the manual tweak.
  const manual = <T,>(apply: (value: T) => void) => (value: T) => {
    setPresetId('custom');
    savePlatformSelection(GENERIC_PLATFORM_SELECTION);
    apply(value);
  };
  // Cover image: the current preview frame at the selected platform's
  // size (canvas size when generic), named next to the video export.
  const coverPlan = platformCoverPlan(base, presetId, canvas);
  // Publish pack: Arabic text sheet (title/description/hashtags plus the
  // video/cover file names) downloaded next to the export. The meta
  // fields above persist per project and per platform across exports,
  // so the pack downloads filled with this platform's own text; state
  // keeps the raw typing (hashtags canonicalize on save/in the pack, so
  // a trailing space while typing the next tag is never eaten).
  // Platform subtitles: the selected caption track as an SRT named for
  // the platform, downloadable next to the video (YouTube/Shorts want
  // the .srt upload beside it). No captions → no cues, button disabled,
  // and the pack/readiness below report the gap instead of hiding it.
  const subtitlesSrt = subtitles.captions
    ? captionsToSrt(subtitles.captions, state.items, state.fps)
    : '';
  const subtitlesCueCount = subtitles.captions
    ? captionPages(subtitles.captions, state.items, state.fps).length
    : 0;
  const subtitlesPlan = platformSubtitlesPlan(base, presetId, subtitlesCueCount);
  const hasSubtitles = subtitlesPlan.hasSubtitles;
  const downloadSubtitles = () => {
    downloadBlob(
      new Blob(['\uFEFF' + subtitlesSrt], { type: 'text/plain;charset=utf-8' }),
      subtitlesPlan.filename,
    );
  };
  // Batch subtitles: the same SRT text, one file per ticked platform
  // under that platform's filename, downloaded sequentially with a
  // small pause between files. Browsers may ask permission for
  // multiple downloads the first time (noted under the buttons).
  const downloadBatchSubtitles = async () => {
    const { subtitles: plans } = platformBatchAssetsPlan({
      base, selected: batchSelected, canvas, cueCount: subtitlesCueCount,
    });
    for (const [index, entry] of plans.entries()) {
      if (index > 0) {
        await new Promise((resolve) => setTimeout(resolve, 350));
      }
      downloadBlob(
        new Blob(['\uFEFF' + subtitlesSrt], { type: 'text/plain;charset=utf-8' }),
        entry.plan.filename,
      );
    }
  };
  // YouTube chapters from the timeline scenes (visual clips in order):
  // first chapter forced to 00:00, and only valid chapters (>=3, each
  // >=10s) are copyable or enter the publish pack; otherwise the
  // dialog explains why instead of producing chapters YouTube would
  // silently ignore. YouTube preset only — other surfaces have no
  // chapter timestamps to paste.
  const chaptersPlan = buildYoutubeChapters(state.items, state.fps, {
    fallbackTitle: (index) => t('场景 {n}', { n: index + 1 }),
  });
  const youtubeChaptersText = presetId === 'youtube' && chaptersPlan.valid
    ? chaptersPlan.text
    : undefined;
  const publishPack = platformPublishPack(base, presetId, video.codec, canvas, publishMeta, { hasSubtitles, chaptersText: youtubeChaptersText });
  const downloadPublishPack = () => {
    downloadBlob(
      new Blob([publishPack.content], { type: 'text/plain;charset=utf-8' }),
      publishPack.filename,
    );
  };
  // Batch publish packs: one text file with the pack of every platform
  // ticked in the batch list, each section filled from that platform's
  // own saved meta. The visible platform uses the live publishMeta
  // state (freshest, raw hashtags included) instead of reloading it.
  // Downloading text is harmless while a batch renders, so this stays
  // enabled during busy/batchRunning; only an empty selection disables.
  const downloadBatchPublishPack = () => {
    const metaByPreset: Record<string, PlatformPublishMeta> = {};
    for (const id of batchSelected) {
      metaByPreset[id] = id === metaPlatform
        ? publishMeta
        : loadPlatformPublishMeta(projectId, id);
    }
    const batchPack = buildBatchPublishPack({
      base,
      selected: batchSelected,
      canvas,
      metaByPreset,
      hasSubtitles,
      chaptersText: chaptersPlan.valid ? chaptersPlan.text : undefined,
    });
    if (!batchPack) return;
    downloadBlob(
      new Blob([batchPack.content], { type: 'text/plain;charset=utf-8' }),
batchPack.filename,
    );
  };
  // Batch delivery manifest: one checklist naming every file the batch
  // produces (video/cover/SRT per platform + publish pack) with sizes,
  // so uploading everywhere is ticking boxes. Text download, harmless
  // while a batch renders; only an empty selection disables it.
  const downloadBatchManifest = () => {
    const manifest = buildBatchManifest({
      base,
      selected: batchSelected,
      canvas,
      cueCount: subtitlesCueCount,
      durationSeconds: canvas.durationSeconds,
    });
    if (!manifest) return;
    downloadBlob(
      new Blob([manifest.content], { type: 'text/plain;charset=utf-8' }),
      manifest.filename,
    );
  };
  // Ready-to-paste caption (title/description/hashtags, platform tag
  // first) for the platform's post box; '' while nothing is typed, which
  // disables the button instead of copying a lone platform tag.
  const publishCaption = buildPublishCaptionText(presetId, publishMeta);
  // Advisory only: warn live when the typed text exceeds what the
  // selected platform accepts; export/copy/download stay available.
  const publishLimitIssues = assessPlatformPublishLimits(presetId, publishMeta);
  // One glanceable readiness summary over everything above (timeline,
  // shape/duration, publish text, cover), derived each render so it
  // updates live while typing or switching platform. Advisory only:
  // it never disables export, copy, or downloads.
  const publishReadiness = assessPlatformPublishReadiness({
    selection: presetId,
    meta: publishMeta,
    canvas,
    hasTimelineItems: state.items.length > 0,
    hasSubtitles,
  });
  // Same checklist for every platform ticked for batch export, so a
  // duration ceiling / aspect mismatch / missing or over-limit text on
  // a platform not shown above surfaces before the batch renders, not
  // after. Each platform is assessed with its own saved meta; the
  // visible platform uses the live publishMeta state, like the batch
  // publish pack. Derived each render, so it tracks selection, meta
  // edits, and canvas/duration changes live. Advisory only: it never
  // disables the batch export button.
  const batchReadiness = assessPlatformBatchReadiness({
    selected: batchSelected,
    canvas,
    hasTimelineItems: state.items.length > 0,
    hasSubtitles,
    metaByPreset: Object.fromEntries(batchSelected.map((id) => [
      id,
      id === metaPlatform ? publishMeta : loadPlatformPublishMeta(projectId, id),
    ])),
  });
  // Estimated output size of the whole batch (preset video bitrate x
  // timeline duration per platform; audio/container excluded, so a
  // floor) shown under the batch readiness block before rendering.
  const batchEstimate = estimatePlatformBatchSize({
    selected: batchSelected,
    durationSeconds: canvas.durationSeconds,
  });
  // Per-platform "~size" labels beside each ticked checkbox, so the
  // weight of one platform's file is visible before ticking more.
  const batchSizeLabels = batchEstimateSizeLabels(batchEstimate);
  const copyYoutubeChapters = async () => {
    if (!youtubeChaptersText) return;
    const copied = await copyTextToClipboard(youtubeChaptersText);
    setChaptersCopyState(copied ? 'copied' : 'failed');
    if (copied) setTimeout(() => setChaptersCopyState(''), 2000);
  };
  // Pinned comment: copied on its own (never part of the caption) so it
  // can be pasted as the first comment and pinned right after posting.
  const copyPinnedComment = async () => {
    const text = publishMeta.pinnedComment.trim();
    if (!text) return;
    const copied = await copyTextToClipboard(text);
    setPinnedCopyState(copied ? 'copied' : 'failed');
    if (copied) setTimeout(() => setPinnedCopyState(''), 2000);
  };
  const copyPublishCaption = async () => {
    if (!publishCaption) return;
    const copied = await copyTextToClipboard(publishCaption);
    setPublishCopyState(copied ? 'copied' : 'failed');
    if (copied) setTimeout(() => setPublishCopyState(''), 2000);
  };
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverError, setCoverError] = useState('');
  const downloadCover = async () => {
    setCoverBusy(true);
    setCoverError('');
    try {
      await downloadPlatformCover({
        state, project, base, selection: presetId, frame: getPlayhead?.() ?? 0,
      });
    } catch (reason) {
      setCoverError(displaySurfaceError(
        reason instanceof Error ? reason.message : String(reason), t, '封面生成失败',
      ));
    } finally {
      setCoverBusy(false);
    }
  };
  // Batch covers: the still renders once and each ticked platform gets
  // its own sized/named JPEG, sequentially. Platforms that fail are
  // named in the existing cover error line instead of vanishing;
  // browsers may ask permission for multiple downloads (noted under
  // the buttons).
  const downloadBatchCovers = async () => {
    setCoverBusy(true);
    setCoverError('');
    try {
      const result = await downloadPlatformCoversBatch({
        state, project, base, selected: batchSelected, frame: getPlayhead?.() ?? 0,
      });
      if (result.failed.length > 0) {
        setCoverError(t('部分平台封面生成失败：{platforms}', {
          platforms: result.failed
            .map((entry) => t(platformPresetById(entry.presetId)?.label ?? entry.presetId))
            .join(', '),
        }));
      }
    } catch (reason) {
      setCoverError(displaySurfaceError(
        reason instanceof Error ? reason.message : String(reason), t, '封面生成失败',
      ));
    } finally {
      setCoverBusy(false);
    }
  };
  return (
    <>
      <Row label={t('发布平台预设')}>
        <select
          className="cc-export-select"
          value={presetId}
          onChange={(event) => choosePreset(event.target.value)}
          disabled={busy}
        >
          <option value="custom">{t('自定义（手动）')}</option>
          {PLATFORM_PRESETS.map((entry) => (
            <option key={entry.id} value={entry.id}>{t(entry.label)}</option>
          ))}
        </select>
      </Row>
      {preset && (
        <p className="cc-export-footnote">
          {t('目标 {width}×{height}（{ratio}）· {fps} fps · {mbps} Mbps', {
            width: preset.width, height: preset.height, ratio: preset.ratio,
            fps: preset.fps, mbps: preset.bitrateMbps,
          })}
          {' · '}
          {t('字幕安全区：避开底部 {bottom}% 与右侧 {right}% 的平台按钮区。', {
            bottom: Math.round(preset.safeArea.bottom * 100),
            right: Math.round(preset.safeArea.right * 100),
          })}
        </p>
      )}
      {presetIssues.map((issue) => (
        <p key={issue.code} className="cc-export-error" role="alert">{t(issue.messageKey, issue.params)}</p>
      ))}
      <Row label={t('批量导出到多个平台')}>
        <div className="cc-export-publish-actions">
          <button
            type="button"
            className="cc-export-cancel"
            onClick={() => void onRunBatch(batchSelected)}
            disabled={busy || batchRunning || batchSelected.length === 0 || state.items.length === 0}
          >
            {t('导出所选全部平台（{count}）', { count: batchSelected.length })}
          </button>
          <button
            type="button"
            className="cc-export-cancel"
            onClick={downloadBatchPublishPack}
            disabled={batchSelected.length === 0}
          >
            {t('下载所选平台发布包（{count}）', { count: batchSelected.length })}
          </button>
          <button
            type="button"
            className="cc-export-cancel"
            onClick={() => void downloadBatchCovers()}
            disabled={busy || coverBusy || batchSelected.length === 0 || state.items.length === 0}
          >
            {t('下载所选平台封面图（{count}）', { count: batchSelected.length })}
          </button>
          <button
            type="button"
            className="cc-export-cancel"
            onClick={() => void downloadBatchSubtitles()}
            disabled={!hasSubtitles || batchSelected.length === 0}
          >
            {t('下载所选平台字幕 SRT（{count}）', { count: batchSelected.length })}
          </button>
          <button
            type="button"
            className="cc-export-cancel"
            onClick={downloadBatchManifest}
            disabled={batchSelected.length === 0}
          >
            {t('下载所选平台交付清单（{count}）', { count: batchSelected.length })}
          </button>
          {batchRunning && (
            <button type="button" className="cc-export-cancel" onClick={onCancelBatch}>
              {t('取消批量导出')}
            </button>
          )}
        </div>
      </Row>
      <p className="cc-export-footnote">
        {t('可多选平台，将按列表顺序逐个导出，每个平台一个文件；某个平台失败不会影响其余平台。')}
      </p>
      <p className="cc-export-footnote">
        {t('批量下载封面与字幕时，浏览器可能会询问是否允许多个文件下载。')}
      </p>
      <div className="cc-export-publish-actions">
        <button
          type="button"
          className="cc-export-cancel"
          onClick={() => applyQuickBatchSelection('all')}
          disabled={busy || batchRunning || batchSelected.length === PLATFORM_PRESETS.length}
        >
          {t('全选')}
        </button>
        <button
          type="button"
          className="cc-export-cancel"
          onClick={() => applyQuickBatchSelection('vertical')}
          disabled={busy || batchRunning || batchIsVerticalOnly}
        >
          {t('仅 9:16 竖屏平台')}
        </button>
        <button
          type="button"
          className="cc-export-cancel"
          onClick={() => applyQuickBatchSelection('none')}
          disabled={busy || batchRunning || batchSelected.length === 0}
        >
          {t('取消全选')}
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 4 }}>
        {PLATFORM_PRESETS.map((entry) => (
          <label key={entry.id} className="cc-export-footnote" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={batchSelected.includes(entry.id)}
              disabled={busy || batchRunning}
              onChange={() => toggleBatch(entry.id)}
            />
            <span>
              {t(entry.label)} · {entry.ratio}
              {batchSizeLabels.has(entry.id) && (
                <>
                  {' · '}
                  <bdi dir="ltr" style={{ unicodeBidi: 'isolate' }}>
                    {batchSizeLabels.get(entry.id)}
                  </bdi>
                </>
              )}
            </span>
          </label>
        ))}
      </div>
      {batchReadiness.platforms.length > 0 && (
        <>
          <p className="cc-export-footnote" role="status">
            {t('批量就绪：{ready}/{total} 个平台全部就绪（仅提醒，不阻止批量导出）。', {
              ready: batchReadiness.totals.fullyReady,
              total: batchReadiness.totals.platforms,
            })}
          </p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 2 }}>
            {batchReadiness.platforms.map((entry) => (
              <li key={entry.presetId} className="cc-export-footnote">
                {entry.ready ? '✓ ' : '! '}
                {t(entry.label)}
                {` · ${entry.readyCount}/${entry.totalCount}`}
                {entry.failing.length > 0 && (
                  <>
                    {' · '}
                    {entry.failing.map((item) => t(item.labelKey)).join(', ')}
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {batchEstimate.platforms.length > 0 && batchEstimate.durationSeconds > 0 && (
        <p className="cc-export-footnote" role="status">
          {t('批量导出预计总大小约 {size}（{count} 个平台 · {seconds} 秒，仅视频码率估算）。', {
            size: formatEstimatedBytes(batchEstimate.totalBytes),
            count: batchEstimate.platforms.length,
            seconds: Math.round(batchEstimate.durationSeconds),
          })}
        </p>
      )}
      {batchSelected.length === 0 && (
        <p className="cc-export-footnote">{t('请至少选择一个平台。')}</p>
      )}
      {batchQueue.length > 0 && (
        <>
          <p className="cc-export-footnote" role="status">
            {t('批量导出：已完成 {done}/{total} · {percent}%', {
              done: batchProgress.done + batchProgress.failed + batchProgress.cancelled,
              total: batchProgress.total,
              percent: batchProgress.percent,
            })}
          </p>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 2 }}>
            {batchQueue.map((item) => (
              <li key={item.presetId} className="cc-export-footnote">
                {item.status === 'done' ? '✓ ' : item.status === 'failed' ? '! ' : '· '}
                {t(item.label)}
                {' · '}
                <bdi dir="ltr" style={{ unicodeBidi: 'isolate' }}>{item.filename}</bdi>
                {' · '}
                {t(BATCH_STATUS_LABELS[item.status])}
                {item.status === 'running' ? ` ${item.percent}%` : ''}
                {item.status === 'failed' && item.error
                  ? ` · ${displayExportFailureMessage(item.error, t, '导出失败')}`
                  : ''}
              </li>
            ))}
          </ul>
          {batchProgress.finished && (
            <>
              <p className="cc-export-footnote" role="status">
                {t('批量导出已完成：成功 {done}，失败 {failed}，取消 {cancelled}。', {
                  done: batchProgress.done,
                  failed: batchProgress.failed,
                  cancelled: batchProgress.cancelled,
                })}
              </p>
              {batchSavedAt !== null && (
                <p className="cc-export-footnote">
                  {t('上次批量导出时间：{time}', { time: formatLocaleDateTime(batchSavedAt) })}
                </p>
              )}
              <div className="cc-export-publish-actions">
                {retryIds.length > 0 && (
                  <button
                    type="button"
                    className="cc-export-cancel"
                    onClick={() => void onRunBatch(retryIds, { retry: true })}
                    disabled={busy || batchRunning || state.items.length === 0}
                  >
                    {t('重试失败/已取消的平台（{count}）', { count: retryIds.length })}
                  </button>
                )}
                <button
                  type="button"
                  className="cc-export-cancel"
                  onClick={onClearBatchSummary}
                  disabled={batchRunning}
                >
                  {t('清除批量导出摘要')}
                </button>
              </div>
            </>
          )}
        </>
      )}
      <Row label={t('下载封面图')}>
        <button
          type="button"
          className="cc-export-cancel"
          onClick={() => void downloadCover()}
          disabled={busy || coverBusy || state.items.length === 0}
        >
          {coverBusy ? t('正在生成封面…') : t('下载封面图')}
        </button>
      </Row>
      <p className="cc-export-footnote">
        {t('封面取当前预览帧，尺寸 {width}×{height}，文件 {filename}。', {
          width: coverPlan.width, height: coverPlan.height, filename: coverPlan.filename,
        })}
      </p>
      {coverError && <p className="cc-export-error" role="alert">{coverError}</p>}
      <p className="cc-export-footnote">
        {t('每个平台在该项目中保留自己的发布文本。')}
      </p>
      <Row label={t('发布标题')}>
        <input
          className="cc-export-select cc-export-meta-input"
          value={publishMeta.title}
          maxLength={PUBLISH_TITLE_MAX}
          placeholder={t('输入发布标题（可选）')}
          onChange={(event) => updatePublishMeta({ title: event.target.value })}
          disabled={busy}
        />
      </Row>
      <Row label={t('发布描述')}>
        <textarea
          className="cc-export-select cc-export-meta-input"
          value={publishMeta.description}
          rows={3}
          maxLength={PUBLISH_DESCRIPTION_MAX}
          placeholder={t('输入发布描述（可选）')}
          onChange={(event) => updatePublishMeta({ description: event.target.value })}
          disabled={busy}
        />
      </Row>
      <Row label={t('发布标签')}>
        <input
          className="cc-export-select cc-export-meta-input"
          value={publishMeta.hashtags}
          maxLength={PUBLISH_HASHTAGS_MAX}
          placeholder={t('输入标签，如 #AI #视频（可选）')}
          onChange={(event) => updatePublishMeta({ hashtags: event.target.value })}
          disabled={busy}
        />
      </Row>
      <Row label={t('置顶评论')}>
        <textarea
          className="cc-export-select cc-export-meta-input"
          value={publishMeta.pinnedComment}
          rows={2}
          maxLength={PUBLISH_PINNED_COMMENT_MAX}
          placeholder={t('输入置顶评论（可选）')}
          onChange={(event) => updatePublishMeta({ pinnedComment: event.target.value })}
          disabled={busy}
        />
      </Row>
      <p className="cc-export-footnote">
        {t('置顶评论会进入发布包，发布后粘贴为第一条评论并置顶。')}
      </p>
      {publishLimitIssues.map((issue) => (
        <p key={issue.code} className="cc-export-error" role="alert">{t(issue.messageKey, issue.params)}</p>
      ))}
      <Row label={t('下载发布包')}>
        <div className="cc-export-publish-actions">
          <button
            type="button"
            className="cc-export-cancel"
            onClick={downloadPublishPack}
            disabled={busy || state.items.length === 0}
          >
            {t('下载发布包')}
          </button>
          <button
            type="button"
            className="cc-export-cancel"
            onClick={() => void copyPublishCaption()}
            disabled={busy || publishCaption.length === 0}
          >
            {t('复制发布文本')}
          </button>
          <button
            type="button"
            className="cc-export-cancel"
            onClick={() => void copyPinnedComment()}
            disabled={busy || publishMeta.pinnedComment.trim().length === 0}
          >
            {t('复制置顶评论')}
          </button>
          <button
            type="button"
            className="cc-export-cancel"
            onClick={downloadSubtitles}
            disabled={busy || !hasSubtitles}
          >
            {t('下载字幕文件 SRT')}
          </button>
        </div>
      </Row>
      {publishCopyState === 'copied' && (
        <p className="cc-export-footnote" role="status">{t('发布文本已复制')}</p>
      )}
      {publishCopyState === 'failed' && (
        <p className="cc-export-error" role="alert">{t('复制发布文本失败，请手动复制')}</p>
      )}
      {pinnedCopyState === 'copied' && (
        <p className="cc-export-footnote" role="status">{t('置顶评论已复制')}</p>
      )}
      {pinnedCopyState === 'failed' && (
        <p className="cc-export-error" role="alert">{t('复制置顶评论失败，请手动复制')}</p>
      )}
      <p className="cc-export-footnote">
        {t('发布包是文本文件，含标题/描述/标签占位与视频、封面文件名，文件 {filename}。', {
          filename: publishPack.filename,
        })}
      </p>
      <p className="cc-export-footnote">
        {hasSubtitles
          ? t('字幕文件 {filename}，共 {count} 条，可随视频一起上传。', {
            filename: subtitlesPlan.filename, count: subtitlesPlan.cueCount,
          })
          : t('开启字幕后可在此下载 SRT 字幕文件。')}
      </p>
      {presetId === 'youtube' && (
        <>
          <Row label={t('YouTube 章节')}>
            <button
              type="button"
              className="cc-export-cancel"
              onClick={() => void copyYoutubeChapters()}
              disabled={busy || !chaptersPlan.valid}
            >
              {t('复制 YouTube 章节')}
            </button>
          </Row>
          <p className="cc-export-footnote">
            {t('章节从时间线片段生成，第一章固定为 00:00。')}
          </p>
          {chaptersPlan.valid ? (
            <>
              <p className="cc-export-footnote">
                {t('已生成 {count} 个章节，复制后粘贴到 YouTube 描述即可。', {
                  count: chaptersPlan.chapters.length,
                })}
              </p>
              <pre
                className="cc-export-footnote"
                dir="auto"
                style={{ margin: 0, whiteSpace: 'pre-wrap', unicodeBidi: 'plaintext' }}
              >
                {chaptersPlan.text}
              </pre>
            </>
          ) : chaptersPlan.issues.map((issue, index) => (
            <p key={`${issue.code}-${index}`} className="cc-export-error" role="alert">
              {t(issue.messageKey, issue.params)}
            </p>
          ))}
          {chaptersCopyState === 'copied' && (
            <p className="cc-export-footnote" role="status">{t('章节已复制')}</p>
          )}
          {chaptersCopyState === 'failed' && (
            <p className="cc-export-error" role="alert">{t('复制章节失败，请手动复制')}</p>
          )}
        </>
      )}
      <p className="cc-export-footnote" role="status">
        {t('发布就绪清单（{ready}/{total}）', {
          ready: publishReadiness.readyCount, total: publishReadiness.totalCount,
        })}
        {' · '}
        {publishReadiness.allReady
          ? t('全部就绪，可以导出了。')
          : t('还有项目未就绪（仅提醒，不阻止导出）。')}
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 2 }}>
        {publishReadiness.items.map((item) => (
          <li key={item.code} className="cc-export-footnote">
            {item.status === 'ok' ? '✓ ' : '! '}
            {t(item.messageKey, item.params)}
          </li>
        ))}
      </ul>
      <Row label={t('画质策略')}>
        <Segmented
          options={[
            { value: 'balanced', label: t('均衡') },
            { value: 'master', label: t('画质优先') },
          ]}
          value={qualityMode}
          onChange={manual(setQualityMode)}
        />
      </Row>
      <p className="cc-export-footnote">
        {qualityMode === 'master'
          ? t('高清优先预览；导出默认高码率，不主动压缩导入素材。')
          : t('平衡流畅与体积；预览可用轻量副本，导出默认自动码率。')}
      </p>
      <Row label={t('格式 / 编码')}>
        <select
          className="cc-export-select"
          value={video.codec}
          onChange={(event) => manual(video.setCodec)(event.target.value as 'h264' | 'vp8' | 'prores')}
          disabled={busy}
        >
          <option value="h264">MP4 (H.264)</option>
          <option value="vp8">WebM (VP8)</option>
          <option value="prores">{t('ProRes 422 HQ 母带 (.mov)')}</option>
        </select>
      </Row>
      {video.codec === 'prores' && (
        <p className="cc-export-footnote">
          {t('ProRes 母带体积较大，仅本机渲染；适合调色或交给达芬奇继续剪。网发请用 H.264。')}
        </p>
      )}
      <Row label={t('分辨率')}>
        <Segmented options={EXPORT_RESOLUTION_OPTIONS.map((value) => ({ value, label: resolutionLabel(value) }))} value={video.resolution} onChange={manual(video.setResolution)} />
      </Row>
      <Row label={t('帧率')}>
        <Segmented options={EXPORT_FPS.map((value) => ({ value, label: isolateLtr(`${value} fps`) }))} value={video.fps} onChange={manual(video.setFps)} />
      </Row>
      {video.codec !== 'prores' && (
        <Row label={t('码率')}>
          <ExportBitrateControl
            mode={video.bitrateMode}
            customMbps={video.customBitrateMbps}
            resolvedBps={video.resolvedBitrate}
            disabled={busy}
            onModeChange={manual(video.setBitrateMode)}
            onCustomMbpsChange={(value) => manual(video.setCustomBitrateMbps)(clampBitrate(value))}
          />
        </Row>
      )}
    </>
  );
}

interface QaSettingsProps {
  enabled: boolean;
  busy: boolean;
  qa: ExportQaUiState | null;
  onToggle: (enabled: boolean) => void;
}

function QaSettings({ enabled, busy, qa, onToggle }: QaSettingsProps) {
  const t = useT();
  return (
    <>
      <label className="cc-export-toggle cc-export-qa-toggle">
        <span>
          <strong>{t('导出后自动质量检查')}</strong>
          <small>{t('检查画面、声音、剪辑点和字幕安全区；临时失败最多自动复检 3 轮。')}</small>
        </span>
        <input type="checkbox" checked={enabled} onChange={(event) => onToggle(event.target.checked)} disabled={busy} />
      </label>
      {qa && <ExportQaCard qa={qa} />}
    </>
  );
}

interface VideoTabProps extends Omit<VideoSettingsProps, 'canvas'>, QaSettingsProps {}

function VideoTab({ video, busy, qualityMode, setQualityMode, enabled, qa, onToggle, state, base, project, projectId, getPlayhead, subtitles, batchQueue, batchRunning, batchSavedAt, onRunBatch, onCancelBatch, onClearBatchSummary }: VideoTabProps & { state: TimelineState }) {
  const durationSeconds = state.items.reduce(
    (maximum, item) => Math.max(maximum, item.startFrame + item.durationInFrames), 0,
  ) / Math.max(1, state.fps);
  return (
    <>
      <VideoSettings
        video={video}
        canvas={{ width: state.width, height: state.height, durationSeconds }}
        busy={busy} qualityMode={qualityMode} setQualityMode={setQualityMode}
        base={base} state={state} project={project} projectId={projectId} getPlayhead={getPlayhead} subtitles={subtitles}
        batchQueue={batchQueue} batchRunning={batchRunning} batchSavedAt={batchSavedAt} onRunBatch={onRunBatch} onCancelBatch={onCancelBatch} onClearBatchSummary={onClearBatchSummary}
      />
      <QaSettings enabled={enabled} busy={busy} qa={qa} onToggle={onToggle} />
    </>
  );
}

function AudioTab() {
  const t = useT();
  return <InfoCard icon="music" title={t('MP3 音轨')} text={t('提取时间线中的完整混音，视频画面不会写入文件。')} />;
}

function MotionGraphicsTab({ count }: { count: number }) {
  const t = useT();
  return (
    <InfoCard
      icon="sparkles"
      title={count ? tCount('{n} 个动态图层', count) : t('没有可导出的动态图层')}
      text={count
        ? t('逐个生成带透明通道的 ProRes 4444 MOV，方便在其他工程中复用。')
        : t('先在时间线上添加 MG 动画，再从这里生成透明素材。')}
    />
  );
}

function SubtitlesTab({ state, subtitles }: { state: TimelineState; subtitles: ExportSubtitleSettings }) {
  const t = useT();
  return (
    <>
      {!subtitles.tracks.length && (
        <InfoCard icon="captions" title={t('字幕轨尚未开启')} text={t('开启字幕并确认内容后，即可下载字幕稿。')} />
      )}
      <Row label={t('字幕轨道')}>
        <select className="cc-export-select" value={subtitles.trackId} disabled={!subtitles.tracks.length} onChange={(event) => subtitles.setTrackId(event.target.value)}>
          {!subtitles.tracks.length && <option value="">—</option>}
          {subtitles.tracks.map((entry) => <option key={entry.id} value={entry.id}>{trackAlias(state, entry.id)}</option>)}
        </select>
      </Row>
      <Row label={t('格式')}>
        <Segmented
          options={[{ value: 'srt', label: 'SubRip (.srt)' }, { value: 'txt', label: '纯文本 (.txt)' }] as const}
          value={subtitles.format}
          onChange={subtitles.setFormat}
        />
      </Row>
    </>
  );
}

interface XmlTabProps {
  state: TimelineState;
  nleFormat: 'fcp_xml' | 'fcp_xml_resolve';
  includeMg: boolean;
  mgCount: number;
  setNleFormat: (format: 'fcp_xml' | 'fcp_xml_resolve') => void;
  setIncludeMg: (include: boolean) => void;
}

function XmlTab({ state, nleFormat, includeMg, mgCount, setNleFormat, setIncludeMg }: XmlTabProps) {
  const t = useT();
  const backgroundFillCount = fcpxmlBackgroundFillCount(state);
  return (
    <>
      <InfoCard icon="clipboard" title={t('可继续编辑的工程')} text={t('生成带轨道与素材引用的 FCPXML，交给 Premiere Pro 或达芬奇继续制作。')} />
      {backgroundFillCount > 0 && (
        <InfoCard
          icon="film"
          title={t('当前 FCPXML 会保留背景参数，但不生成图层')}
          text={t('OpenChatCut 会把 {n} 个片段的背景填充开关与百分比写入 FCPXML 元数据，但目标剪辑软件不会据此还原模糊图层；如需完全一致，请同时导出成片。', {
            n: backgroundFillCount,
          })}
        />
      )}
      <Row label={t('目标软件')}>
        <Segmented
          options={[{ value: 'fcp_xml', label: 'Premiere Pro' }, { value: 'fcp_xml_resolve', label: '达芬奇' }] as const}
          value={nleFormat}
          onChange={setNleFormat}
        />
      </Row>
      <label className="cc-export-toggle">
        <span><strong>{t('同时打包动态图层')}</strong><small>{t('额外生成带透明通道的 ProRes 4444 MOV。')}</small></span>
        <input type="checkbox" checked={includeMg} onChange={(event) => setIncludeMg(event.target.checked)} disabled={mgCount === 0} />
      </label>
      <p className="cc-export-footnote">{t('导入后，请在剪辑软件中指向原始素材所在文件夹，以重新链接离线片段。')}</p>
    </>
  );
}

interface JianyingExportOutcome {
  draftName: string;
  draftPath: string;
  addedVideos: number;
  addedAudios: number;
  captions: number;
  warnings: string[];
}

function JianyingTab({ project, base }: { project: ProjectDoc; base: string }) {
  const t = useT();
  const initial = loadJianYingDraftPreference();
  const [draftName, setDraftName] = useState(initial.draftName || base);
  const [store, setStore] = useState<JianYingDraftStore>(initial.store);
  const [customDir, setCustomDir] = useState(initial.customDir);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<JianyingExportOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const updateStore = (next: JianYingDraftStore) => {
    setStore(next);
    saveJianYingDraftPreference({ store: next, customDir, draftName: draftName === base ? '' : draftName });
  };
  const run = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setOutcome(null);
    try {
      const body = { draftName: draftName.trim(), ...jianyingDraftPayload(project), ...jianyingDraftTarget(store, customDir) };
      const response = await fetch('/api/external-agent/jianying-export', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => null)) as (JianyingExportOutcome & { ok?: boolean; error?: string }) | null;
      if (!response.ok || !data?.ok) {
        setError(data?.error ? displaySurfaceError(data.error, t, '剪映草稿导出失败') : t('剪映草稿导出失败'));
        return;
      }
      saveJianYingDraftPreference({ store, customDir, draftName: draftName.trim() });
      setOutcome(data);
    } catch (reason) {
      setError(displaySurfaceError(reason instanceof Error ? reason.message : String(reason), t, '剪映草稿导出失败'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <InfoCard icon="video" title={t('生成剪映草稿')}
        text={t('把时间线上的视频、音轨与字幕写入本地草稿库，用剪映或 CapCut 打开即可继续剪辑。')} />
      <Row label={t('草稿名称')}>
        <input className="cc-export-select" dir="auto" value={draftName}
          onChange={(event) => setDraftName(event.target.value)} disabled={busy} />
      </Row>
      <Row label={t('目标草稿库')}>
        <Segmented
          options={[
            { value: 'capcut', label: 'CapCut 草稿库' },
            { value: 'jianying', label: '剪映草稿库' },
            { value: 'custom', label: t('自定义路径') },
          ] as const}
          value={store}
          onChange={updateStore}
        />
      </Row>
      {store === 'jianying' && <p className="cc-export-footnote">{jianyingStoreHint(windowsHost)}</p>}
      {store === 'custom' && (
        <Row label={t('草稿库路径')}>
          <input className="cc-export-select" dir="ltr" placeholder="~/Movies/.../com.lveditor.draft"
            value={customDir}
            onChange={(event) => {
              setCustomDir(event.target.value);
              saveJianYingDraftPreference({ store, customDir: event.target.value, draftName: draftName === base ? '' : draftName });
            }}
            disabled={busy} />
        </Row>
      )}
      <p className="cc-export-footnote">
        {t('剪映 6.0 起草稿文件已加密，本工具生成明文草稿，建议使用剪映 5.9.0 或更早版本打开；CapCut 国际版不受此限制。')}
      </p>
      {error && <p className="cc-export-error" role="alert">{error}</p>}
      {outcome && (
        <div className="cc-export-info">
          <span><Icon name="check" size={19} /></span>
          <div>
            <strong>{t('草稿已生成')} · <bdi>{outcome.draftName}</bdi></strong>
            <p>
              {t('{videos} 个视频 · {audios} 个音轨 · {captions} 条字幕', {
                videos: outcome.addedVideos,
                audios: outcome.addedAudios,
                captions: outcome.captions,
              })}
              <br />
              <span dir="ltr" style={{ unicodeBidi: 'isolate' }}><bdi>{outcome.draftPath}</bdi></span>
              {outcome.warnings.length > 0 && (
                <><br />{joinList(outcome.warnings.map((warning) => displaySurfaceError(warning, t)), getLocale())}</>
              )}
            </p>
          </div>
        </div>
      )}
      <button type="button" className="cc-export-cta" onClick={() => void run()} disabled={busy}>
        {!busy && <Icon name="download" size={17} />}
        {busy ? t('正在生成草稿…') : t('导出到剪映')}
      </button>
    </>
  );
}

export interface ExportTabContentProps extends VideoTabProps, XmlTabProps {
  tab: ExportTab;
  state: TimelineState;
  project: ProjectDoc;
  subtitles: ExportSubtitleSettings;
  mgCount: number;
  base: string;
}

export function ExportTabContent(props: ExportTabContentProps) {
  if (props.tab === 'video') return <VideoTab {...props} />;
  if (props.tab === 'audio') return <AudioTab />;
  if (props.tab === 'mg') return <MotionGraphicsTab count={props.mgCount} />;
  if (props.tab === 'subtitles') return <SubtitlesTab state={props.state} subtitles={props.subtitles} />;
  if (props.tab === 'jianying') return <JianyingTab project={props.project} base={props.base} />;
  return <XmlTab {...props} />;
}
