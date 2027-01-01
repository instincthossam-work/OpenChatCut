import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react';
import type { CaptionsData } from '../captions/types';
import type { IconName } from '../components/icons';
import {
  captionTrackEntries,
  type ProjectDoc,
  type TimelineItem,
  type TimelineState,
  type TrackId,
} from '../editor/types';
import { useT } from '../i18n/locale';
import { isolateAuto, isolateLtr } from '../i18n/bidi';
import { tCount } from '../i18n/count';
import { sanitizeFileName } from '../media/fileName';
import {
  DEFAULT_CUSTOM_BITRATE_MBPS,
  requestedVideoBitrateBps,
  resolveVideoBitrateBps,
  type VideoBitrateMode,
} from './bitrate';
import type { BackgroundExportJob, ExportJobStore } from './backgroundExportStore';
import type { ExportFailure } from './exportFailure';
import { browserScaledExportDimensions } from './browserExport';
import {
  EXPORT_FPS_OPTIONS,
  EXPORT_RESOLUTIONS,
  nearestExportFps,
  type ExportResolution,
} from './mediaSettings';
import {
  defaultBitrateModeForQuality,
  exportResolutionForCanvas,
  getQualityMode,
  setQualityMode,
  subscribeQualityMode,
  type QualityMode,
} from '../media/qualityPolicy';
import type { ExportDestination } from './exportDestination';
import type { BatchExportItem } from './platformBatchExport';
import type { PlatformBatchSession } from './platformBatchSession';
import { exportMediaExtension } from './exportMediaExtension';
import { applyPlatformPreset, platformPresetById } from './platformPresets';
import {
  loadPlatformSelection,
  platformVideoExportBase,
  subscribePlatformSelection,
} from './platformSelection';
import type { ExportEngineInfo, ExportEngineReason } from './exportWorkflowTypes';
import {
  effectiveIncludeMg,
  useExportWorkflow,
  type ExportProgress,
  type ExportQaUiState,
  type ExportTab,
  type RenderEngine,
} from './useExportWorkflow';

export const EXPORT_TABS = [
  { key: 'video', label: '成片', summary: 'MP4 / WebM', icon: 'film' },
  { key: 'audio', label: '音轨', summary: 'MP3', icon: 'music' },
  { key: 'mg', label: '动态图层', summary: 'ProRes 4444', icon: 'sparkles' },
  { key: 'subtitles', label: '字幕稿', summary: 'SRT / TXT', icon: 'captions' },
  { key: 'xml', label: '剪辑工程', summary: 'FCPXML', icon: 'clipboard' },
  { key: 'jianying', label: '剪映草稿', summary: 'CapCut / 剪映', icon: 'video' },
] as const satisfies ReadonlyArray<{ key: ExportTab; label: string; summary: string; icon: IconName }>;

export const EXPORT_ACTION_LABELS: Record<ExportTab, string> = {
  video: '导出成片',
  audio: '提取音轨',
  mg: '导出动态图层',
  subtitles: '下载字幕',
  xml: '生成剪辑工程',
  jianying: '导出剪映草稿',
};

export const EXPORT_FPS = [...EXPORT_FPS_OPTIONS];
export const EXPORT_RESOLUTION_OPTIONS = Object.keys(EXPORT_RESOLUTIONS) as ExportResolution[];
export const DEFAULT_INCLUDE_MG = true;

export type ExportVideoCodec = 'h264' | 'vp8' | 'prores';

export interface ExportVideoSettings {
  codec: ExportVideoCodec;
  setCodec: Dispatch<SetStateAction<ExportVideoCodec>>;
  resolution: ExportResolution;
  setResolution: Dispatch<SetStateAction<ExportResolution>>;
  fps: number;
  setFps: Dispatch<SetStateAction<number>>;
  bitrateMode: VideoBitrateMode;
  setBitrateMode: Dispatch<SetStateAction<VideoBitrateMode>>;
  customBitrateMbps: number;
  setCustomBitrateMbps: Dispatch<SetStateAction<number>>;
  dimensions: { width: number; height: number };
  resolvedBitrate: number;
  requestedBitrate: number | undefined;
}

export interface ExportSubtitleSettings {
  tracks: Array<{ id: TrackId; captions: CaptionsData | null }>;
  trackId: string;
  setTrackId: Dispatch<SetStateAction<string>>;
  format: 'srt' | 'txt';
  setFormat: Dispatch<SetStateAction<'srt' | 'txt'>>;
  captions: CaptionsData | null;
}

export interface ExportWorkflowModel {
  autoQaEnabled: boolean;
  busy: string | null;
  cancelExport: () => void;
  chooseDestination: () => Promise<void>;
  choosingDestination: boolean;
  destination: ExportDestination;
  engineInfo: ExportEngineInfo | null;
  engineReason: ExportEngineReason;
  clock: number;
  error: string | null;
  failure: ExportFailure | null;
  jobs: readonly BackgroundExportJob[];
  progress: ExportProgress | null;
  qa: ExportQaUiState | null;
  renderEngine: RenderEngine;
  resetFeedback: () => void;
  selectedJobId: string | null;
  cancelJob: (jobId: string) => void;
  viewJob: (jobId: string | null) => void;
  run: () => Promise<void>;
  toggleAutoQa: (enabled: boolean) => void;
  batchQueue: readonly BatchExportItem[];
  batchRunning: boolean;
  batchSavedAt: number | null;
  runBatch: (
    selectedPresetIds: readonly string[],
    options?: { retry?: boolean },
  ) => Promise<void>;
  cancelBatch: () => void;
  clearBatchSummary: () => void;
}

export interface ExportDialogModel {
  tab: ExportTab;
  setTab: Dispatch<SetStateAction<ExportTab>>;
  video: ExportVideoSettings;
  subtitles: ExportSubtitleSettings;
  nleFormat: 'fcp_xml' | 'fcp_xml_resolve';
  setNleFormat: Dispatch<SetStateAction<'fcp_xml' | 'fcp_xml_resolve'>>;
  includeMg: boolean;
  setIncludeMg: Dispatch<SetStateAction<boolean>>;
  mgItems: TimelineItem[];
  base: string;
  outputName: string;
  videoSummary: string;
  workflow: ExportWorkflowModel;
  disabled: boolean;
  qualityMode: QualityMode;
  setQualityMode: (mode: QualityMode) => void;
}

function useVideoSettings(state: TimelineState, qualityMode: QualityMode): ExportVideoSettings {
  // A persisted platform selection (shared with the preview safe-zone picker)
  // seeds the settings so the preset label in the dialog matches reality from
  // the first render; 'generic' keeps the quality/canvas defaults below.
  const [initialPreset] = useState(() => {
    const preset = platformPresetById(loadPlatformSelection());
    return preset ? applyPlatformPreset(preset) : null;
  });
  const [codec, setCodec] = useState<ExportVideoCodec>(initialPreset?.codec ?? 'h264');
  const [resolution, setResolution] = useState<ExportResolution>(
    () => initialPreset?.resolution ?? exportResolutionForCanvas(state, qualityMode),
  );
  const [fps, setFps] = useState(() => initialPreset?.fps ?? nearestExportFps(state.fps));
  const [bitrateMode, setBitrateMode] = useState<VideoBitrateMode>(
    () => initialPreset?.bitrateMode ?? defaultBitrateModeForQuality(qualityMode),
  );
  const [customBitrateMbps, setCustomBitrateMbps] = useState(
    initialPreset?.customBitrateMbps ?? DEFAULT_CUSTOM_BITRATE_MBPS,
  );
  // Re-apply quality defaults when the user toggles balanced ↔ master (or the
  // canvas size changes). The mount run is skipped by comparing against the
  // previous values: the initial state already holds those defaults — or the
  // persisted platform preset, which a mount-time reset would clobber. The
  // comparison (not a first-run flag) also survives StrictMode's double
  // effect invocation in development.
  const qualityDefaultsFor = useRef({ qualityMode, width: state.width, height: state.height });
  useEffect(() => {
    const previous = qualityDefaultsFor.current;
    if (previous.qualityMode === qualityMode
      && previous.width === state.width && previous.height === state.height) return;
    qualityDefaultsFor.current = { qualityMode, width: state.width, height: state.height };
    setResolution(exportResolutionForCanvas({ width: state.width, height: state.height }, qualityMode));
    setBitrateMode(defaultBitrateModeForQuality(qualityMode));
    // Master quality keeps ProRes available but does not force it (file size).
    setCodec((current) => (qualityMode !== 'master' && current === 'prores' ? 'h264' : current));
  }, [qualityMode, state.width, state.height]);
  const dimensions = browserScaledExportDimensions(state, resolution);
  const bitrateInput = { mode: bitrateMode, ...dimensions, fps, customMbps: customBitrateMbps };
  const resolvedBitrate = resolveVideoBitrateBps(bitrateInput);
  // ProRes is mezzanine: remotion ignores bitrate; do not send a false target.
  const requestedBitrate = codec === 'prores' ? undefined : requestedVideoBitrateBps(bitrateInput);
  return {
    codec, setCodec, resolution, setResolution, fps, setFps, bitrateMode, setBitrateMode,
    customBitrateMbps, setCustomBitrateMbps, dimensions,
    resolvedBitrate,
    requestedBitrate,
  };
}

function useSubtitleSettings(state: TimelineState): ExportSubtitleSettings {
  const tracks = useMemo(() => captionTrackEntries(state).filter((entry) => entry.captions), [state]);
  const [trackId, setTrackId] = useState(tracks[0]?.id ?? '');
  const [format, setFormat] = useState<'srt' | 'txt'>('srt');
  useEffect(() => {
    if (!tracks.some((entry) => entry.id === trackId)) setTrackId(tracks[0]?.id ?? '');
  }, [tracks, trackId]);
  return {
    tracks,
    trackId,
    setTrackId,
    format,
    setFormat,
    captions: tracks.find((entry) => entry.id === trackId)?.captions ?? null,
  };
}

function outputName(base: string, tab: ExportTab, video: ExportVideoSettings, subtitles: ExportSubtitleSettings, nleFormat: 'fcp_xml' | 'fcp_xml_resolve', mgOutput: string): string {
  if (tab === 'video') {
    return `${base}.${exportMediaExtension('video', video.codec)}`;
  }
  if (tab === 'audio') return `${base}.mp3`;
  if (tab === 'subtitles') return `${base}.${subtitles.format}`;
  if (tab === 'xml') return `${base}-${nleFormat === 'fcp_xml_resolve' ? 'resolve' : 'premiere'}.fcpxml`;
  if (tab === 'jianying') return `${base}-jianying`;
  return mgOutput;
}

export function useExportDialogModel({ state, project, projectId, projectName, exportJobs, batchSession, onClose }: {
  state: TimelineState;
  project: ProjectDoc;
  projectId: string;
  projectName: string;
  exportJobs: ExportJobStore;
  batchSession: PlatformBatchSession;
  onClose: () => void;
}): ExportDialogModel {
  const t = useT();
  const [tab, setTab] = useState<ExportTab>('video');
  const qualityMode = useSyncExternalStore(subscribeQualityMode, getQualityMode, getQualityMode);
  const video = useVideoSettings(state, qualityMode);
  const subtitles = useSubtitleSettings(state);
  const [nleFormat, setNleFormat] = useState<'fcp_xml' | 'fcp_xml_resolve'>('fcp_xml');
  const [includeMg, setIncludeMg] = useState(DEFAULT_INCLUDE_MG);
  const mgItems = useMemo(() => state.items.filter((item) => item.kind === 'motion-graphic'), [state.items]);
  const includeAvailableMg = effectiveIncludeMg(includeMg, mgItems);
  const base = sanitizeFileName(projectName, 'export');
  // Follow the shared platform selection live: switching the preset in this
  // dialog (or the preview picker behind it) saves through
  // savePlatformSelection, which notifies subscribers, so the video file
  // name updates without reopening the dialog.
  const [platformSelection, setPlatformSelection] = useState(loadPlatformSelection);
  useEffect(() => subscribePlatformSelection(setPlatformSelection), []);
  // Only the video tab carries the '-<presetId>' suffix. The workflow's
  // options.base feeds every tab's suggested/actual filename (audio goes
  // through the same server path), so the suffixed base is threaded only
  // while the video tab is active; other tabs keep the plain base exactly.
  // model.base below stays the plain base for the header and jianying draft.
  const exportBase = tab === 'video' ? platformVideoExportBase(base, platformSelection) : base;
  const workflow = useExportWorkflow({
    state, project, timelineId: project.activeTimelineId, projectId, projectName, base: exportBase, tab, codec: video.codec, resolution: video.resolution,
    fps: video.fps, requestedVideoBitrate: video.requestedBitrate,
    subtitleFormat: subtitles.format, subtitleCaptions: subtitles.captions,
    nleFormat, includeMg: includeAvailableMg, mgItems, onClose,
  }, exportJobs, batchSession);
  const name = outputName(exportBase, tab, video, subtitles, nleFormat, tCount('{n} 个透明 MOV 文件', mgItems.length));
  const qualityTag = qualityMode === 'master' ? ` · ${t('画质优先')}` : '';
  const codecLabel = video.codec === 'prores'
    ? 'MOV · ProRes 422 HQ'
    : video.codec === 'h264' ? 'MP4 · H.264' : 'WebM · VP8';
  const rateLabel = video.codec === 'prores'
    ? t('母带')
    : `${(video.resolvedBitrate / 1_000_000).toFixed(1)} Mbps`;
  // The summary mixes Latin codec names with translated words ("母带", "画质优先"),
  // so each part is isolated by its own nature: a translated word follows its own
  // text, and a size, a rate or a frame rate keeps its left-to-right order.
  const videoSummary = [
    isolateAuto(codecLabel),
    isolateLtr(`${video.dimensions.width}×${video.dimensions.height}`),
    isolateLtr(`${video.fps} fps`),
    isolateAuto(rateLabel),
    qualityTag ? isolateAuto(qualityTag) : '',
  ].filter(Boolean).join(' · ');
  const disabled = !!workflow.busy
    || workflow.batchRunning
    || (tab === 'subtitles' && !subtitles.captions)
    || (tab === 'mg' && mgItems.length === 0);
  return {
    tab, setTab, video, subtitles, nleFormat, setNleFormat, includeMg, setIncludeMg,
    mgItems, base, outputName: name, videoSummary, workflow, disabled,
    qualityMode, setQualityMode,
  };
}
