import { useEffect, useRef, useState } from 'react';
import { theme, themeAlpha } from '../../theme';
import { ratioLabel, type ProjectDoc } from '../../editor/types';
import type { EditorCommands } from '../../editor/store';
import { useT } from '../../i18n/locale';
import { Icon } from '../icons';
import { nextTimelineDeleteConfirm } from './timelineDeleteConfirm';

/** Default names are stored as `序列 N` / `X 副本` at creation; show them localized. */
function displayTimelineName(name: string, t: ReturnType<typeof useT>): string {
  // The generated names do not always carry the same spacing, and a name the
  // user typed is passed through the dictionary unchanged, so an Arabic name
  // still shows as written while a stored Chinese one is translated.
  const seq = name.match(/^序列\s*(\d+)$/);
  if (seq) return t('序列 {n}', { n: seq[1] });
  const copy = name.match(/^(.+?)\s*副本$/);
  if (copy && copy[1]) return `${displayTimelineName(copy[1], t)} ${t('副本')}`;
  return t(name);
}

interface TimelineTabsProps {
  doc: ProjectDoc;
  commands: EditorCommands;
}

/** Bottom sequence-tab bar: switch / add / rename /
 * duplicate / delete timelines, plus a one-click 9:16 vertical copy for
 * long→short retargeting. */
export function TimelineTabs({ doc, commands }: TimelineTabsProps) {
  const t = useT();

  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => { if (renaming) inputRef.current?.select(); }, [renaming]);
  // The delete arm expires on its own so a forgotten arm can't delete a
  // whole sequence on a later stray click.
  useEffect(() => {
    if (!armedDeleteId) return;
    const timer = setTimeout(() => setArmedDeleteId(null), 5000);
    return () => clearTimeout(timer);
  }, [armedDeleteId]);

  const timelines = doc.timelines.filter((t) => !t.hidden).sort((a, b) => a.order - b.order);
  const commitRename = () => {
    if (renaming && draft.trim()) commands.renameTimeline(renaming, draft.trim());
    setRenaming(null);
  };

  if (timelines.length <= 1) return null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '4px 8px', borderTop: `0.5px solid ${theme.border}`, background: theme.panel, overflowX: 'auto', flexShrink: 0 }}>
      {timelines.map((tl) => {
        const active = tl.id === doc.activeTimelineId;
        return (
          <div
            key={tl.id}
            onClick={() => { setArmedDeleteId(null); if (!active) commands.switchTimeline(tl.id); }}
            onDoubleClick={() => { setArmedDeleteId(null); setRenaming(tl.id); setDraft(tl.name); }}
            title={t('单击切换 · 双击重命名')}
            style={{
      display: 'flex', alignItems: 'center', gap: 6, padding: '4px 8px', borderRadius: 4, cursor: 'pointer', flexShrink: 0,
              background: active ? themeAlpha.accent(0.14) : 'transparent',
              border: `0.5px solid ${active ? theme.accent : theme.border}`,
              color: active ? theme.text : theme.textDim,
            }}
          >
            {renaming === tl.id ? (
              <input
                ref={inputRef}
                value={draft}
                autoFocus
                onChange={(e) => setDraft(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onBlur={commitRename}
                onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenaming(null); }}
                style={{ width: 88, background: theme.bg, color: theme.text, border: `0.5px solid ${theme.borderLight}`, borderRadius: 4, padding: '1px 4px', fontSize: 12, fontFamily: 'inherit' }}
              />
            ) : (
              <span style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{displayTimelineName(tl.name, t)}</span>
            )}
            <span style={{ fontSize: 10, color: theme.textDim, fontVariantNumeric: 'tabular-nums', background: theme.bg, borderRadius: 4, padding: '0 4px' }}>{ratioLabel(tl.width, tl.height)}</span>
            {timelines.length > 1 && (
              armedDeleteId === tl.id ? (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    const next = nextTimelineDeleteConfirm(armedDeleteId, tl.id);
                    setArmedDeleteId(next.armedId);
                    if (next.shouldDelete) commands.deleteTimeline(tl.id);
                  }}
                  title={t('确认删除')}
                  style={{ background: 'none', border: 'none', color: theme.danger, cursor: 'pointer', fontSize: 12, lineHeight: 1, padding: 0, whiteSpace: 'nowrap' }}
                >{t('确认删除')}</button>
              ) : (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    const next = nextTimelineDeleteConfirm(armedDeleteId, tl.id);
                    setArmedDeleteId(next.armedId);
                    if (next.shouldDelete) commands.deleteTimeline(tl.id);
                  }}
                  title={t('删除该序列')}
                  style={{ background: 'none', border: 'none', color: theme.textDim, cursor: 'pointer', fontSize: 13, lineHeight: 1, padding: 0 }}
                >×</button>
              )
            )}
          </div>
        );
      })}
      <span style={{ width: 6 }} />
      <button onClick={() => commands.createTimeline()} title={t('新建序列')} style={tabBtn}>{t('＋序列')}</button>
      <button onClick={() => commands.duplicateTimeline(doc.activeTimelineId)} title={t('复制当前序列')} style={{ ...tabBtn, display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon name="copy" size={13} />{t('复制')}</button>
      <button
        onClick={() => commands.duplicateTimeline(doc.activeTimelineId, { retarget: { width: 1080, height: 1920, fit: 'cover' }, name: '竖屏' })}
        title={t('把当前序列复制为 9:16 竖屏（长转短）')}
        style={{ ...tabBtn, display: 'inline-flex', alignItems: 'center', gap: 4 }}
      ><Icon name="swap" size={13} />{t('竖屏副本')}</button>
    </div>
  );
}

const tabBtn: React.CSSProperties = {
  background: 'none', border: `0.5px solid ${theme.border}`, color: theme.textDim, cursor: 'pointer',
      fontSize: 12, borderRadius: 4, padding: '4px 8px', whiteSpace: 'nowrap', flexShrink: 0,
};
