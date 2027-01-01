// "Clean Assets" panel: scan after opening - first clear the orphan project documents (smoke/old test residue),
// Then list the uploaded files that are not referenced by all projects, check and delete them in batches (disk + IDB cache).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { theme, themeAlpha } from '../theme';
import { useT } from '../i18n/locale';
import { isolateFileName, isolateLtr } from '../i18n/bidi';
import { tCount } from '../i18n/count';
import { Icon } from '../components/icons';
import { scanUnreferenced, deleteUploadFile, nextCleanupDeleteConfirm, type UploadFileInfo } from '../persist/mediaCleanup';
import { displayTimelineError } from '../components/timeline/timelineError';

interface MediaCleanupDialogProps {
  onClose: () => void;
}

function fmtBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${n} B`;
}

function fmtDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function MediaCleanupDialog({ onClose }: MediaCleanupDialogProps) {
  const t = useT();
  const [files, setFiles] = useState<UploadFileInfo[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Armed delete confirmation, keyed to the exact selection it was armed
  // for; expires on its own (same 5s as the studio/version pattern) and
  // never survives closing the dialog (unmount) or a rescan.
  const [armedKey, setArmedKey] = useState<string | null>(null);
  const pickedKey = useMemo(() => [...picked].sort().join('\n'), [picked]);
  const armed = armedKey !== null && armedKey === pickedKey;
  useEffect(() => {
    if (!armedKey) return;
    const timer = setTimeout(() => setArmedKey(null), 5000);
    return () => clearTimeout(timer);
  }, [armedKey]);

  const rescan = useCallback(async () => {
    setArmedKey(null);
    setFiles(null);
    try {
      const scan = await scanUnreferenced();
      setFiles(scan.files);
      setPicked(new Set(scan.files.map((f) => f.name)));
      if (scan.orphanDocsPurged > 0) setNote(tCount('已顺手清掉 {n} 份孤儿工程文档(测试残留)', scan.orphanDocsPurged));
    } catch (err) {
      setFiles([]);
      setNote(t('扫描失败:{msg}', { msg: displayTimelineError(err instanceof Error ? err.message : String(err), t) }));
    }
  }, [t]);
  useEffect(() => { void rescan(); }, [rescan]);

  const pickedBytes = useMemo(
    () => (files ?? []).filter((f) => picked.has(f.name)).reduce((s, f) => s + f.bytes, 0),
    [files, picked],
  );

  const toggle = (name: string) => {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const removePicked = async () => {
    if (!files || picked.size === 0) return;
    setBusy(true);
    let ok = 0;
    let fail = 0;
    for (const f of files) {
      if (!picked.has(f.name)) continue;
      if (await deleteUploadFile(f.name).catch(() => false)) ok += 1;
      else fail += 1;
    }
    setBusy(false);
    // Two counts in one sentence: tCount takes one, so both numbers are isolated
    // instead - a bare number in an Arabic sentence can pick up the paragraph's
    // direction, and a deleted count beside a failed count must not swap.
    setNote(fail
      ? t('已删 {ok} 个,{fail} 个失败', { ok: isolateLtr(String(ok)), fail: isolateLtr(String(fail)) })
      : tCount('已删 {n} 个文件', ok));
    await rescan();
  };

  return (
    <div style={overlay} onClick={onClose}>
      <div style={panel} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 16px', borderBottom: `0.5px solid ${theme.border}` }}>
          <span style={{ color: theme.accent, display: 'inline-flex' }}><Icon name="trash" size={15} /></span>
          <b style={{ fontSize: 13.5 }}>{t('清理素材')}</b>
          <span style={{ color: theme.textDim, fontSize: 12 }}>{t('列出所有工程都不引用的上传文件')}</span>
          <button onClick={onClose} style={{ ...miniBtn, marginInlineStart: 'auto' }} title={t('关闭')}>✕</button>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '6px 8px' }}>
          {files === null && <div style={hint}>{t('扫描中…(逐工程收集引用)')}</div>}
          {files !== null && files.length === 0 && <div style={hint}>{t('没有无主素材,盘上很干净 ✨')}</div>}
          {files?.map((f) => (
            <label key={f.name} style={row}>
              <input type="checkbox" checked={picked.has(f.name)} onChange={() => toggle(f.name)} style={{ accentColor: theme.accent }} />
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12.5 }}>{isolateFileName(f.name)}</span>
              <span style={cell}>{isolateLtr(fmtBytes(f.bytes))}</span>
              <span style={{ ...cell, width: 76 }}>{fmtDate(f.mtimeMs)}</span>
            </label>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderTop: `0.5px solid ${theme.border}` }}>
          {note && <span style={{ color: theme.textDim, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{note}</span>}
          <span style={{ marginInlineStart: 'auto', color: theme.textDim, fontSize: 12, flexShrink: 0 }}>
            {tCount('已选 {n} 个 · {size}', picked.size, { size: isolateLtr(fmtBytes(pickedBytes)) })}
          </span>
          <button
            onClick={() => {
              const next = nextCleanupDeleteConfirm(armedKey, pickedKey);
              setArmedKey(next.armedKey);
              if (next.shouldDelete) void removePicked();
            }}
            disabled={busy || picked.size === 0}
            aria-label={armed ? t('确认删除所选文件') : t('删除所选')}
            title={armed ? t('确认删除所选文件') : t('删除所选')}
            style={dangerBtn}
          >
            {busy ? t('删除中…') : armed ? t('确认删除所选文件') : t('删除所选')}
          </button>
        </div>
      </div>
    </div>
  );
}

const overlay: React.CSSProperties = {
  position: 'fixed', inset: 0, zIndex: 120, background: themeAlpha.shadow(0.55),
  display: 'grid', placeItems: 'center',
};
const panel: React.CSSProperties = {
  width: 560, maxWidth: 'calc(100vw - 48px)', maxHeight: 'calc(100vh - 96px)',
  display: 'flex', flexDirection: 'column',
    background: theme.panel, border: `0.5px solid ${theme.borderLight}`, borderRadius: 6,
  boxShadow: `0 24px 64px ${themeAlpha.shadow(0.5)}`, color: theme.text,
};
const hint: React.CSSProperties = { padding: '28px 12px', textAlign: 'center', color: theme.textDim, fontSize: 12.5 };
const row: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 10, padding: '6px 10px', borderRadius: 6, cursor: 'pointer',
};
const cell: React.CSSProperties = { color: theme.textDim, fontSize: 11.5, fontVariantNumeric: 'tabular-nums', flexShrink: 0, width: 64, textAlign: 'end' };
const miniBtn: React.CSSProperties = { background: 'none', border: 'none', color: theme.textDim, cursor: 'pointer', fontSize: 13, padding: '2px 6px', borderRadius: 5 };
const dangerBtn: React.CSSProperties = {
  background: theme.accent, border: 'none', color: theme.onAccent, cursor: 'pointer',
  fontSize: 12.5, padding: '6px 14px', borderRadius: 4, flexShrink: 0,
};
