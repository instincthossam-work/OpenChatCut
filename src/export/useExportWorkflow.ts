import { useRef, useState, useSyncExternalStore } from 'react';
import { useT } from '../i18n/locale';
import { tCount } from '../i18n/count';
import { loadExportAutoQaPreference, saveExportAutoQaPreference } from './autoQa';
import { createArtifactExporters } from './artifactExportOperations';
import {
  type BackgroundExportJobSetters,
  type BackgroundExportJob,
  type ExportJobStore,
} from './backgroundExportStore';
import { createExportVerifier } from './exportQaOperation';
import { createExportRunner } from './exportRunOperation';
import {
  ensureExportDestinationWritable,
  exportDestinationErrorMessage,
  exportDestinationTargetPath,
} from './exportDestination';
import type { ExportDestination } from './exportDestination';
import { immutableExportSnapshot } from './exportMediaPlan';
import { exportMediaExtension } from './exportMediaExtension';
import { materializeBlobMedia } from './materializeBlobMedia';
import {
  createServerExporter,
  rebindAndResumePersistedServerExport,
  retirePersistedServerExport,
} from './serverExportOperation';
import { createVideoExporter } from './videoExportOperation';
import { useExportDestination } from './useExportDestination';
import { requestedVideoBitrateBps } from './bitrate';
import { applyPlatformPreset, platformPresetById } from './platformPresets';
import {
  buildBatchExportQueue,
  buildBatchRetryQueue,
  runBatchExportQueue,
  type BatchExportItemOutcome,
} from './platformBatchExport';
import type { PlatformBatchSession } from './platformBatchSession';
import type {
  BrowserAbortRef,
  ExportEngineInfo,
  ExportOperationResult,
  ExportEngineReason,
  ExportProgress,
  ExportQaUiState,
  RenderEngine,
  Translate,
  UseExportWorkflowOptions,
  WorkflowOperations,
} from './exportWorkflowTypes';

export type {
  ExportPhase,
  ExportProgress,
  ExportQaUiState,
  ExportTab,
  RenderEngine,
} from './exportWorkflowTypes';

const COMMITTED_EXPORT = Object.freeze({ targetCommitted: true }) satisfies ExportOperationResult;

export function effectiveIncludeMg(
  includeMg: boolean,
  mgItems: ReadonlyArray<unknown>,
): boolean {
  return includeMg && mgItems.length > 0;
}

function createWorkflowOperations(
  options: UseExportWorkflowOptions,
  autoQaEnabled: boolean,
  browserAbortRef: BrowserAbortRef,
  destination: ExportDestination,
  setters: BackgroundExportJobSetters,
  targetPath: string,
  t: Translate,
): WorkflowOperations {
  const verifyCompletedExport = createExportVerifier({ fps: options.fps, state: options.state, t, ...setters });
  const exportServer = createServerExporter({
    autoQaEnabled,
    destination,
    options,
    targetPath,
    t,
    verifyCompletedExport,
    ...setters,
  });
  const artifacts = createArtifactExporters({ destination, options, t, tCount, ...setters });
  const exportVideo = createVideoExporter({
    autoQaEnabled,
    browserAbortRef,
    destination,
    exportServerVideo: (signal) => exportServer('video', signal),
    options,
    verifyCompletedExport,
    t,
    ...setters,
  });
  return {
    exportAudio: async (signal) => { await exportServer('audio', signal); return COMMITTED_EXPORT; },
    exportMg: async (signal) => { await artifacts.exportMg(signal); return COMMITTED_EXPORT; },
    exportSubtitles: async (signal) => { await artifacts.exportSubtitles(signal); return COMMITTED_EXPORT; },
    exportVideo: async (signal) => { await exportVideo(signal); return COMMITTED_EXPORT; },
    exportXml: async (signal) => { await artifacts.exportXml(signal); return COMMITTED_EXPORT; },
  };
}

export function suggestedExportFilename(options: UseExportWorkflowOptions): string | undefined {
  if (options.tab === 'video') return `${options.base}.${exportMediaExtension('video', options.codec)}`;
  if (options.tab === 'audio') return `${options.base}.mp3`;
  if (options.tab === 'subtitles') return `${options.base}.${options.subtitleFormat}`;
  if (options.tab === 'xml' && !effectiveIncludeMg(options.includeMg, options.mgItems)) {
    const suffix = options.nleFormat === 'fcp_xml_resolve' ? 'resolve' : 'premiere';
    return `${options.base}-${suffix}.fcpxml`;
  }
  return undefined;
}

function snapshotWorkflowOptions(options: UseExportWorkflowOptions): UseExportWorkflowOptions {
  return Object.freeze({
    ...options,
    includeMg: effectiveIncludeMg(options.includeMg, options.mgItems),
    state: immutableExportSnapshot(options.state),
    ...(options.project ? { project: immutableExportSnapshot(options.project) } : {}),
    subtitleCaptions: immutableExportSnapshot(options.subtitleCaptions),
    mgItems: immutableExportSnapshot(options.mgItems),
  });
}

const EMPTY_WORKFLOW = {
  busy: null,
  clock: 0,
  engineInfo: null,
  engineReason: null,
  error: null,
  failure: null,
  progress: null,
  qa: null,
  renderEngine: 'idle',
} satisfies {
  busy: string | null;
  clock: number;
  engineInfo: ExportEngineInfo | null;
  engineReason: ExportEngineReason;
  error: string | null;
  failure: null;
  progress: ExportProgress | null;
  qa: ExportQaUiState | null;
  renderEngine: RenderEngine;
};
const RECOVERED_SERVER_EXPORT_PREFIX = 'server-export-';

export function initialExportDialogJobId(jobs: readonly BackgroundExportJob[]): string | null {
  // Reopening a finished export should offer a new export, while a render still
  // in progress must retain its progress/cancel controls. Keep failure feedback.
  const active = jobs.findLast((job) => !['completed', 'failed', 'cancelled'].includes(job.progress.phase));
  if (active) return active.id;
  const latest = jobs.at(-1);
  return latest?.progress.phase === 'completed' ? null : latest?.id ?? null;
}

function recoveredServerRenderId(jobId: string | null): string | null {
  return jobId?.startsWith(RECOVERED_SERVER_EXPORT_PREFIX)
    ? jobId.slice(RECOVERED_SERVER_EXPORT_PREFIX.length)
    : null;
}

export function useExportWorkflow(
  options: UseExportWorkflowOptions,
  exportJobs: ExportJobStore,
  batchSession: PlatformBatchSession,
) {
  const t = useT();
  const initialJobs = exportJobs.getSnapshot().jobs;
  const [viewedJobId, setViewedJobId] = useState<string | null>(() => initialExportDialogJobId(initialJobs));
  const [setupError, setSetupError] = useState<string | null>(null);
  const browserAbortRef = useRef<AbortController | null>(null);
  const [autoQaEnabled, setAutoQaEnabled] = useState(() => loadExportAutoQaPreference().enabled);
  const destinationState = useExportDestination(suggestedExportFilename(options));
  // The batch session lives in the workspace, not this dialog hook, so
  // closing/reopening the dialog keeps the queue, its progress and cancel.
  const batchSnapshot = useSyncExternalStore(
    batchSession.subscribe, batchSession.getSnapshot, batchSession.getSnapshot,
  );
  const jobSnapshot = useSyncExternalStore(exportJobs.subscribe, exportJobs.getSnapshot, exportJobs.getSnapshot);
  const viewedJob = viewedJobId ? jobSnapshot.jobs.find((job) => job.id === viewedJobId) : undefined;
  const state = viewedJob ?? EMPTY_WORKFLOW;

  const run = async () => {
    // A running batch owns the export path even if the viewed job already
    // finished (e.g. dialog reopened between batch items).
    if (batchSnapshot.running) {
      setSetupError(t('批量导出正在进行，请等它完成后再导出。'));
      return;
    }
    if (state.busy) return;
    if (state.progress?.phase === 'completed') {
      options.onClose();
      return;
    }
    const retainedRenderId = recoveredServerRenderId(viewedJobId);
    if (retainedRenderId) {
      try {
        const retired = await retirePersistedServerExport(retainedRenderId);
        if (!retired) {
          setSetupError(t('此导出正在由另一个窗口恢复，请稍后重试'));
          return;
        }
      } catch (error) {
        setSetupError(exportDestinationErrorMessage(error, t));
        return;
      }
    }
    const filename = suggestedExportFilename(options) ?? `${options.base}-${options.tab}`;
    let targetPath: string;
    try {
      targetPath = exportDestinationTargetPath(destinationState.destination, filename, t);
    } catch (error) {
      setSetupError(exportDestinationErrorMessage(error, t));
      return;
    }
    setSetupError(null);
    let capturedOptions: UseExportWorkflowOptions;
    try {
      capturedOptions = await captureOptions();
    } catch (error) {
      setSetupError(exportDestinationErrorMessage(error, t));
      return;
    }
    const jobId = startExportJob(capturedOptions, filename, targetPath, destinationState.destination);
    setViewedJobId(jobId);
  };
  // Snapshot + materialize once; a batch derives every item's variant from
  // this one capture so all platforms export the identical timeline.
  const captureOptions = async (): Promise<UseExportWorkflowOptions> => {
    let capturedOptions = snapshotWorkflowOptions(options);
    const mediaPlanSnapshot = capturedOptions.project
      ? {
          ...capturedOptions.project,
          activeTimelineId: capturedOptions.timelineId ?? capturedOptions.project.activeTimelineId,
        }
      : capturedOptions.state;
    // The shared materialization preflight returns only a fully renderable
    // selected-timeline closure; any failed reachable blob rejects before a job.
    capturedOptions = await materializeBlobMedia(capturedOptions, { mediaPlanSnapshot });
    return capturedOptions;
  };
  const startExportJob = (
    capturedOptions: UseExportWorkflowOptions,
    filename: string,
    targetPath: string,
    capturedDestination: ExportDestination,
  ): string => exportJobs.start({
    label: filename,
    targetPath,
    async execute({ signal, setters }) {
      const operations = createWorkflowOperations(
        capturedOptions,
        autoQaEnabled,
        browserAbortRef,
        capturedDestination,
        setters,
        targetPath,
        t,
      );
      const execute = createExportRunner({
        busy: null,
        operations,
        options: capturedOptions,
        prepareDestination: () => ensureExportDestinationWritable(capturedDestination),
        progress: null,
        signal,
        targetPath,
        t,
        ...setters,
      });
      await execute();
    },
  });
  // A batch item is a normal background export job; the queue advances only
  // when that job reaches a terminal phase, so items truly run sequentially
  // through the same single-export path (server/browser routing, QA,
  // destination write) instead of a parallel fake pipeline.
  const waitForJob = (jobId: string, reportPercent: (percent: number) => void): Promise<BackgroundExportJob> => (
    new Promise((resolve) => {
      const check = () => {
        const job = exportJobs.getSnapshot().jobs.find((entry) => entry.id === jobId);
        if (!job) return;
        reportPercent(job.progress.percent);
        if (['completed', 'failed', 'cancelled'].includes(job.progress.phase)) {
          unsubscribe();
          resolve(job);
        }
      };
      const unsubscribe = exportJobs.subscribe(check);
      check();
    })
  );
  const runBatch = async (
    selectedPresetIds: readonly string[],
    runOptions?: { retry?: boolean },
  ) => {
    if (batchSnapshot.running || state.busy) return;
    // Retry keeps the previous queue whole (done items preserved, only
    // the selected failed/cancelled reset to pending); a fresh batch
    // builds a new queue from the selection. Either way an empty queue
    // (nothing selected, or nothing actually retryable) starts nothing.
    const queue = runOptions?.retry
      ? buildBatchRetryQueue(
        batchSnapshot.queue, options.base, selectedPresetIds,
        exportMediaExtension('video', 'h264'),
      )
      : buildBatchExportQueue(
        options.base, selectedPresetIds, exportMediaExtension('video', 'h264'),
      );
    if (queue.length === 0) return;
    // A single-file destination would write every item to the same file
    // (and the job store dedupes active jobs by target path), so batch
    // needs a folder or the browser downloads destination.
    const destination = destinationState.destination;
    if (destination.type === 'browser-file' || destination.type === 'desktop-file') {
      setSetupError(t('当前保存位置是单个文件，批量导出需要选择文件夹或浏览器下载目录。'));
      return;
    }
    if (exportJobs.getSnapshot().jobs.some(
      (job) => !['completed', 'failed', 'cancelled'].includes(job.progress.phase),
    )) {
      setSetupError(t('已有导出正在进行，请等它完成后再批量导出。'));
      return;
    }
    if (recoveredServerRenderId(viewedJobId)) {
      setSetupError(t('此导出正在由另一个窗口恢复，请稍后重试'));
      return;
    }
    setSetupError(null);
    let started = false;
    try {
      const capturedOptions = await captureOptions();
      // Claim the session only once capture succeeded; tryStart refuses if
      // another batch began meanwhile, and then this run must not proceed.
      started = batchSession.tryStart(queue);
      if (!started) return;
      await runBatchExportQueue(queue, async (item, reportPercent): Promise<BatchExportItemOutcome> => {
        const preset = platformPresetById(item.presetId);
        if (!preset) return { status: 'failed', error: null };
        const settings = applyPlatformPreset(preset);
        const variant: UseExportWorkflowOptions = {
          ...capturedOptions,
          base: item.fileBase,
          tab: 'video',
          codec: settings.codec,
          resolution: settings.resolution,
          fps: settings.fps,
          requestedVideoBitrate: requestedVideoBitrateBps({
            mode: settings.bitrateMode,
            width: preset.width,
            height: preset.height,
            fps: settings.fps,
            customMbps: settings.customBitrateMbps,
          }),
        };
        const targetPath = exportDestinationTargetPath(destination, item.filename);
        const jobId = startExportJob(variant, item.filename, targetPath, destination);
        batchSession.setCurrentJobId(jobId);
        setViewedJobId(jobId);
        const job = await waitForJob(jobId, reportPercent);
        batchSession.setCurrentJobId(null);
        if (job.progress.phase === 'completed') return { status: 'done' };
        if (job.progress.phase === 'cancelled') return { status: 'cancelled' };
        return { status: 'failed', error: job.error };
      }, {
        shouldCancel: () => batchSession.isCancelRequested(),
        onUpdate: (nextQueue) => batchSession.update(nextQueue),
      });
    } catch (error) {
      setSetupError(exportDestinationErrorMessage(error, t));
    } finally {
      // Only the run that claimed the session may finish it; a refused
      // tryStart (or a failed capture) leaves the other batch untouched.
      if (started) batchSession.finish();
    }
  };
  const cancelBatch = () => {
    const jobId = batchSession.requestCancel();
    if (jobId) exportJobs.cancel(jobId);
    browserAbortRef.current?.abort();
  };
  const chooseDestination = async () => {
    setSetupError(null);
    try {
      const selected = await destinationState.chooseDestination();
      const renderId = recoveredServerRenderId(viewedJobId);
      if (!selected || !renderId || !viewedJob) return;
      const targetPath = exportDestinationTargetPath(selected, viewedJob.label, t);
      const jobId = await rebindAndResumePersistedServerExport({
        destination: selected,
        exportJobs,
        renderId,
        t,
        targetPath,
      });
      setViewedJobId(jobId);
    } catch (reason) {
      setSetupError(exportDestinationErrorMessage(reason, t));
    }
  };
  const toggleAutoQa = (enabled: boolean) => {
    setAutoQaEnabled(enabled);
    saveExportAutoQaPreference({ enabled });
  };

  return {
    autoQaEnabled,
    busy: state.busy,
    chooseDestination,
    choosingDestination: destinationState.choosingDestination,
    destination: destinationState.destination,
    engineInfo: state.engineInfo,
    engineReason: state.engineReason,
    batchQueue: batchSnapshot.queue,
    batchRunning: batchSnapshot.running,
    batchSavedAt: batchSnapshot.savedAt,
    runBatch,
    cancelBatch,
    clearBatchSummary: () => batchSession.clearSummary(),
    cancelExport: () => {
      // Cancelling the viewed job mid-batch must not let the queue quietly
      // start the next platform: stop the batch as a whole.
      if (batchSnapshot.running) batchSession.requestCancel();
      if (viewedJobId) exportJobs.cancel(viewedJobId);
      browserAbortRef.current?.abort();
    },
    cancelJob: (jobId: string) => { exportJobs.cancel(jobId); },
    clock: state.clock || Date.now(),
    error: state.error ?? setupError,
    failure: state.failure,
    jobs: jobSnapshot.jobs,
    progress: state.progress,
    qa: state.qa,
    renderEngine: state.renderEngine,
    resetFeedback: () => {
      setSetupError(null);
      setViewedJobId(null);
    },
    run,
    selectedJobId: viewedJobId,
    toggleAutoQa,
    viewJob: setViewedJobId,
  };
}
