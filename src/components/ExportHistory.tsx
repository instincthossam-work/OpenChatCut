import { useEffect, useState } from 'react';
import { theme, themeAlpha } from '../theme';
import { Icon } from './icons';
import { TopBarIconButton } from './TopBarIconButton';
import { listExportHistory, clearExportHistory, nextClearExportHistoryConfirm, type ExportRecord } from '../persist/exportHistoryStore';
import { t, useT } from '../i18n/locale';
import { isolateFileName, isolateLtr } from '../i18n/bidi';
import { tCount } from '../i18n/count';

// Export history. Self-contained: renders its own topbar trigger
// button AND the popover. GLOBAL history (single-user app) — loads straight from
// IDB, takes ZERO props, so it can drop into the TopBar with no wiring.

/** "Just / N minutes ago / N hours ago / N days ago". */
function relTime(ms: number): string {
  const diff = Math.max(0, Date.now() - ms);
  const min = Math.floor(diff / 60_000);
  if (min < 1) return t('刚刚');
  if (min < 60) return tCount('{n} 分钟前', min);
  const hr = Math.floor(min / 60);
  if (hr < 24) return tCount('{n} 小时前', hr);
  return tCount('{n} 天前', Math.floor(hr / 24));
}

/** bytes → "1.2 MB" / "340 KB" / "12 B" */
function fmtSize(bytes?: number): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) return '';
  if (bytes >= 1_048_576) return isolateLtr(`${(bytes / 1_048_576).toFixed(1)} MB`);
  if (bytes >= 1024) return isolateLtr(`${Math.round(bytes / 1024)} KB`);
  return isolateLtr(`${bytes} B`);
}

// Every format the store can hold needs a label here: an unmapped one falls
// through to the raw enum, which paints English inside the Arabic UI.
const FORMAT_LABEL: Record<string, string> = { video: '视频', audio: '音频', subtitles: '字幕', xml: 'XML' };

function meta(r: ExportRecord, t: (key: string) => string): string {
  const size = fmtSize(r.sizeBytes);
  const format = FORMAT_LABEL[r.format] ? t(FORMAT_LABEL[r.format]!) : r.format.toUpperCase();
  return [format, r.codec, size].filter(Boolean).join(' · ');
}

export function ExportHistory() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [records, setRecords] = useState<ExportRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  // Armed confirmation expires on its own (same 5s as the studio pattern),
  // and never survives closing/reopening the popover.
  useEffect(() => {
    if (!confirmClear) return;
    const timer = setTimeout(() => setConfirmClear(false), 5000);
    return () => clearTimeout(timer);
  }, [confirmClear]);
  useEffect(() => { if (!open) setConfirmClear(false); }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    listExportHistory().then((list) => { if (!cancelled) { setRecords(list); setLoading(false); } });
    return () => { cancelled = true; };
  }, [open]);

  const handleClear = async () => {
    const next = nextClearExportHistoryConfirm(confirmClear);
    setConfirmClear(next.armed);
    if (!next.shouldClear) return;
    await clearExportHistory();
    setRecords([]);
  };

  return (
    <>
      <TopBarIconButton icon="download" label={t('导出历史')} onClick={() => setOpen(true)} />

      {open && (
        <div onClick={() => setOpen(false)} style={backdrop}>
          <div onClick={(e) => e.stopPropagation()} style={card}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '13px 16px', borderBottom: `0.5px solid ${theme.border}` }}>
              <span style={{ color: theme.accent, lineHeight: 0 }}><Icon name="download" size={17} /></span>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{t('导出历史')}</span>
              <button onClick={() => setOpen(false)} title={t('关闭')} style={iconBtn}><Icon name="x" size={15} /></button>
            </div>

            <div style={{ padding: 12, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6, minHeight: 120 }}>
              {loading ? (
                <div style={emptyState}>{t('加载中…')}</div>
              ) : records.length === 0 ? (
                <div style={emptyState}>{t('还没有导出记录')}</div>
              ) : (
                records.map((r) => (
                  <div key={r.id} style={row}>
                    <span style={{ color: theme.textDim, lineHeight: 0 }}><Icon name="clock" size={14} /></span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{isolateFileName(r.name)}</div>
                      <div style={{ fontSize: 11, color: theme.textDim }}>{meta(r, t)} · {relTime(r.createdAt)}</div>
                    </div>
                    {r.destinationId && window.openChatCutDesktop?.revealExport && (
                      <button type="button" onClick={() => {
                        void window.openChatCutDesktop?.revealExport(r.destinationId!, r.name).catch(() => undefined);
                      }}
                        aria-label={t('打开文件夹')} title={t('打开文件夹')} style={folderBtn}>
                        <Icon name="folder" size={14} />
                        <span>{t('打开文件夹')}</span>
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '12px 16px', borderTop: `0.5px solid ${theme.border}` }}>
              <button onClick={handleClear} disabled={records.length === 0}
                aria-label={confirmClear ? t('确认清空历史') : t('清空历史')}
                style={{ ...ghostBtn, opacity: records.length === 0 ? 0.4 : 1, cursor: records.length === 0 ? 'default' : 'pointer' }}>
                {confirmClear ? t('确认清空历史') : t('清空历史')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const backdrop: React.CSSProperties = {
  position: 'fixed', inset: 0, background: themeAlpha.shadow(0.55), zIndex: 60,
  display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
};
const card: React.CSSProperties = {
  width: 420, maxWidth: '100%', maxHeight: '80vh', display: 'flex', flexDirection: 'column',
    background: theme.panel, color: theme.text, border: `0.5px solid ${theme.border}`, borderRadius: 6,
  boxShadow: `0 20px 60px ${themeAlpha.shadow(0.5)}`,
};
const row: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 9, background: theme.panelAlt,
    border: `0.5px solid ${theme.border}`, borderRadius: 4, padding: '7px 10px',
};
const emptyState: React.CSSProperties = { padding: '24px 0', textAlign: 'center', fontSize: 12.5, color: theme.textDim };
const iconBtn: React.CSSProperties = { background: 'none', border: 'none', color: theme.textDim, cursor: 'pointer', padding: 3, lineHeight: 0 };
const ghostBtn: React.CSSProperties = {
  background: 'none', border: `0.5px solid ${theme.border}`, color: theme.text,
    borderRadius: 4, padding: '5px 12px', fontSize: 12.5, whiteSpace: 'nowrap',
};
const folderBtn: React.CSSProperties = {
  height: 28, flex: '0 0 auto', display: 'inline-flex', alignItems: 'center', gap: 5,
  padding: '0 9px', border: `0.5px solid ${theme.border}`, borderRadius: 4,
  background: 'transparent', color: theme.textDim, cursor: 'pointer', fontSize: 11.5,
};
