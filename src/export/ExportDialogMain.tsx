import type { ProjectDoc, TimelineState } from '../editor/types';
import { isolateAuto } from '../i18n/bidi';
import { useT } from '../i18n/locale';
import { ExportDestinationBar } from './ExportDestinationBar';
import { translateTargetPathPrefix } from './exportDestinationModel';
import { ExportFooter } from './ExportDialogFooter';
import { ExportTabContent } from './ExportDialogTabs';
import { EXPORT_TABS, type ExportDialogModel } from './useExportDialogModel';
import type { ExportTab, RenderEngine } from './useExportWorkflow';
import type { ExportEngineInfo } from './exportWorkflowTypes';
import { displayExportFailureMessage } from './exportFailure';

function RenderBadge({ tab, renderEngine, engine, reason }: {
  tab: ExportTab;
  renderEngine: RenderEngine;
  engine: ExportEngineInfo | null;
  reason: string | null;
}) {
  const t = useT();
  const label = tab !== 'video' ? t('本机渲染')
    : engine ? t(engine.label)
      : renderEngine === 'checking' ? t('正在检测本机') : t('本机自适应');
  const accelerated = tab !== 'video' || engine?.hardware;
  return <span className={`cc-export-local-badge${accelerated ? ' accelerated' : ''}`} title={reason ? t(reason) : undefined}><i />{label}</span>;
}

function ExportMainHeader({ model }: { model: ExportDialogModel }) {
  const t = useT();
  const activeTab = EXPORT_TABS.find((entry) => entry.key === model.tab) ?? EXPORT_TABS[0];
  return (
    <div className="cc-export-main-header">
      <div><h3>{t(activeTab.label)}</h3><p>{t(activeTab.summary)}</p></div>
      <RenderBadge tab={model.tab} renderEngine={model.workflow.renderEngine}
        engine={model.workflow.engineInfo} reason={model.workflow.engineReason} />
    </div>
  );
}

function BackgroundExportJobs({ model }: { model: ExportDialogModel }) {
  const t = useT();
  const { jobs, selectedJobId, viewJob, cancelJob } = model.workflow;
  if (jobs.length === 0) return null;
  return (
    <section className="cc-export-progress" aria-label={t('后台导出任务')}>
      <div className="cc-export-progress-head">
        <strong>{t('后台导出')}</strong>
        <span>{jobs.length}</span>
      </div>
      {jobs.map((job) => {
        const terminal = job.progress.phase === 'completed'
          || job.progress.phase === 'failed'
          || job.progress.phase === 'cancelled';
        return (
          <div className="cc-export-progress-meta" key={job.id}>
            <button type="button" onClick={() => viewJob(job.id)}
              aria-pressed={selectedJobId === job.id}>
              {isolateAuto(job.label)} · {phaseLabel(job.progress.phase, t)} · <span dir="ltr">{job.progress.percent}%</span>
            </button>
            {!terminal && (
              <button type="button" onClick={() => cancelJob(job.id)}>{t('取消')}</button>
            )}
          </div>
        );
      })}
    </section>
  );
}

const CLEANUP_LABEL_KEYS: Record<string, string> = {
  'not-required': '无需清理',
  succeeded: '清理成功',
  failed: '清理失败',
};

function StructuredExportFailure({ model }: { model: ExportDialogModel }) {
  const t = useT();
  const failure = model.workflow.failure;
  if (!failure) return model.workflow.error
    ? <p className="cc-export-error">{displayExportFailureMessage(model.workflow.error, t, '导出失败')}</p>
    : null;
  return (
    <div className="cc-export-error" role="alert">
      <strong>{displayExportFailureMessage(failure.message, t, '导出失败')}</strong>
      {/* The stage and code are diagnostics: the stage is translated, and the
          raw pair stays in the tooltip so a report can still quote it. */}
      <div title={`${failure.stage} · ${failure.code}`}>
        {t(failure.stage)} · {failure.retryable ? t('可重试') : t('不可重试')}
      </div>
      <div>{t('清理：{status}', { status: t(CLEANUP_LABEL_KEYS[failure.cleanupStatus] ?? failure.cleanupStatus) })}</div>
      {failure.targetPath && <div dir="ltr" style={{ unicodeBidi: 'isolate', textAlign: 'start' }}><bdi>{translateTargetPathPrefix(failure.targetPath, t)}</bdi></div>}
      {failure.mediaIssues?.length ? (
        <ul>
          {failure.mediaIssues.map((issue, index) => (
            <li key={`${issue.code}-${issue.itemId ?? issue.source ?? index}`}>
              {issue.itemId ? `${issue.itemId}: ` : ''}{displayExportFailureMessage(issue.message, t, '导出媒体不可用')}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// The job phase is a machine token (queued, rendering, failed...). Showing it
// raw put the English word "failed" in the middle of an Arabic row.
function phaseLabel(phase: string, t: (key: string) => string): string {
  switch (phase) {
    case 'queued': return isolateAuto(t('等待中'));
    case 'rendering': return isolateAuto(t('渲染中'));
    case 'encoding': return isolateAuto(t('导出中'));
    case 'completed': return isolateAuto(t('完成'));
    case 'failed': return isolateAuto(t('失败'));
    case 'cancelled': return isolateAuto(t('已取消'));
    default: return isolateAuto(phase);
  }
}

export function ExportDialogMain({ state, project, projectId, model, getPlayhead }: { state: TimelineState; project: ProjectDoc; projectId: string; model: ExportDialogModel; getPlayhead?: () => number }) {
  const { workflow } = model;
  return (
    <main className="cc-export-main">
      <ExportMainHeader model={model} />
      <div className="cc-export-content" role="tabpanel" id={`cc-export-content-${model.tab}`}
        aria-labelledby={`cc-export-tab-${model.tab}`}>
        <ExportTabContent
          tab={model.tab} state={state} project={project} projectId={projectId} video={model.video} subtitles={model.subtitles}
          busy={!!workflow.busy || workflow.batchRunning} enabled={workflow.autoQaEnabled} qa={workflow.qa}
          batchQueue={workflow.batchQueue} batchRunning={workflow.batchRunning} batchSavedAt={workflow.batchSavedAt}
          onRunBatch={workflow.runBatch} onCancelBatch={workflow.cancelBatch} onClearBatchSummary={workflow.clearBatchSummary}
          qualityMode={model.qualityMode} setQualityMode={model.setQualityMode}
          onToggle={workflow.toggleAutoQa} nleFormat={model.nleFormat}
          setNleFormat={model.setNleFormat} includeMg={model.includeMg}
          setIncludeMg={model.setIncludeMg} mgCount={model.mgItems.length} base={model.base} getPlayhead={getPlayhead}
        />
        <StructuredExportFailure model={model} />
      </div>
      <BackgroundExportJobs model={model} />
      {model.tab !== 'jianying' && (
        <ExportDestinationBar busy={!!workflow.busy} choosing={workflow.choosingDestination}
          destination={workflow.destination} onChoose={workflow.chooseDestination} />
      )}
      <ExportFooter tab={model.tab} outputName={model.outputName} videoSummary={model.videoSummary}
        disabled={model.disabled} workflow={workflow} />
    </main>
  );
}
