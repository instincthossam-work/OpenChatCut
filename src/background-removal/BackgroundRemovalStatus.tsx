import { useEffect, useSyncExternalStore } from 'react';
import { useT } from '../i18n/locale';
import { displaySurfaceError } from '../i18n/surfaceError';
import { isolateFileName } from '../i18n/bidi';
import { theme, themeAlpha } from '../theme';
import {
  cancelRemovalJob, dismissRemovalJob, getRemovalJobSnapshot, subscribeRemovalJob,
  type RemovalJobSnapshot,
} from './removalJobs';

const FINISHED_AUTO_DISMISS_MS = 4000;

function statusText(job: RemovalJobSnapshot, t: ReturnType<typeof useT>): string {
  switch (job.phase) {
    case 'preparing': return t('正在加载人像分割模型…');
    case 'processing': return job.totalFrames > 1
      ? t('正在去除背景… {done}/{total} 帧', { done: job.framesDone, total: job.totalFrames })
      : t('正在去除背景…');
    case 'saving': return t('正在保存到素材池…');
    case 'done': return t('背景已去除，新素材已加入素材池');
    case 'cancelled': return t('已取消去除背景');
    default: return t('去除背景失败：{error}', { error: displaySurfaceError(job.error ?? '', t, '请重试') });
  }
}

/** Floating progress card with Cancel for the single background-removal job. */
export function BackgroundRemovalStatus() {
  const t = useT();
  const job = useSyncExternalStore(subscribeRemovalJob, getRemovalJobSnapshot, getRemovalJobSnapshot);
  const running = !!job && (job.phase === 'preparing' || job.phase === 'processing' || job.phase === 'saving');
  useEffect(() => {
    if (!job || running || job.phase === 'failed') return;
    const timer = setTimeout(dismissRemovalJob, FINISHED_AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [job, running]);
  if (!job) return null;
  const percent = Math.round(job.progress * 100);
  return (
    <div role="status" aria-live="polite" style={{
      // Bottom-center, like the app's other status toast. Anchored to a physical
      // right edge it landed in the corner the chat panel occupies in Arabic and
      // covered the composer while a removal job ran; a screenshot showed it.
      position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 16, zIndex: 1000, width: 300, padding: '10px 12px',
      background: theme.panelAlt, color: theme.text, border: `0.5px solid ${theme.borderLight}`,
      borderRadius: 6, boxShadow: `0 12px 36px ${themeAlpha.shadow(0.55)}`, fontSize: 12,
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <strong style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {t('去除背景')} · {isolateFileName(job.name)}
        </strong>
        {running
          ? <button type="button" onClick={cancelRemovalJob} style={buttonStyle}>{t('取消')}</button>
          : <button type="button" onClick={dismissRemovalJob} style={buttonStyle} aria-label={t('关闭')}>×</button>}
      </div>
      <div style={{ color: job.phase === 'failed' ? theme.accent : theme.textMuted, marginBottom: running ? 6 : 0, lineHeight: 1.35 }}>
        {statusText(job, t)}
      </div>
      {running && (
        <div aria-hidden style={{ height: 4, borderRadius: 2, background: theme.border, overflow: 'hidden' }}>
          <div style={{ width: `${percent}%`, height: '100%', background: theme.accent, transition: 'width 120ms linear' }} />
        </div>
      )}
    </div>
  );
}

const buttonStyle: React.CSSProperties = {
  background: 'none', color: theme.text, border: `0.5px solid ${theme.border}`, borderRadius: 4,
  padding: '2px 8px', fontSize: 11.5, cursor: 'pointer',
};
