import { lazy, Suspense, useState, useEffect, useRef } from 'react';
import { theme } from '../theme';
import { Icon } from './icons';
import { ExportHistory } from './ExportHistory';
import { GenerationActivity } from './GenerationActivity';
import { SkinPicker } from './settings/SkinPicker';
import { loadMcpGuideDialog } from './settings/mcpGuideLoader';
import { ALL_LOCALES, RTL_LOCALES, getLocale, setLocale, useT, type Locale } from '../i18n/locale';
import { LANGUAGE_MARKS, NATIVE_LANGUAGE_NAMES } from '../i18n/nativeLanguageNames';
import { invokeAction, bindAction } from '../shortcuts/actionRegistry';
import { DesktopWindowControls } from './DesktopWindowControls';
import { TopBarIconButton } from './TopBarIconButton';

// Lazy, like the dashboard's copy of this dialog. A static import here put the
// whole MCP guide into the editor's eager chunk and made every lazy() built on
// loadMcpGuideDialog ineffective, dashboard included — both top bars have to go
// through the thunk for either to be split.
const McpGuideDialog = lazy(() => loadMcpGuideDialog().then((m) => ({ default: m.McpGuideDialog })));

/** The open language menu. Exported so a render test can read what it offers. */
export function LanguageMenuView({ locale, translate, onPick }: {
  locale: Locale;
  translate: (key: string) => string;
  onPick: (locale: Locale) => void;
}) {
  return (
    <div role="menu" aria-label={translate('切换界面语言')}
      style={{ position: 'absolute', top: 26, insetInlineEnd: 0, zIndex: 130, minWidth: 132, padding: 4, background: theme.panel, border: `0.5px solid ${theme.border}`, borderRadius: 6, boxShadow: '0 12px 32px rgba(0,0,0,0.4)' }}>
      {ALL_LOCALES.map((option) => (
        <button key={option} role="menuitemradio" aria-checked={option === locale} type="button"
          dir="auto"
          onClick={() => onPick(option)}
          style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '5px 8px', background: option === locale ? theme.panelAlt : 'none', border: 'none', borderRadius: 4, cursor: 'pointer', color: option === locale ? theme.text : theme.textDim, fontSize: 12, textAlign: 'start' }}>
          <span style={{ minWidth: 12, color: theme.accent }}>{option === locale ? '✓' : ''}</span>
          <span>{NATIVE_LANGUAGE_NAMES[option]}</span>
        </button>
      ))}
    </div>
  );
}

// Language switching: the pill shows the current language and opens a menu that
// lists every supported language in its own script. It used to cycle to the next
// locale on click, so a user reading Arabic landed on Chinese on the first click
// with no way to see what the other options were. First run defaults to the
// system language (or English) — see i18n/locale.ts.
export function LocaleToggle() {
  const t = useT();
  const locale = getLocale();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        className="cc-tip cc-tip-r"
        data-tip={t('切换界面语言')}
        aria-label={t('切换界面语言')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        style={{ minWidth: 30, height: 22, background: 'none', border: `0.5px solid ${theme.border}`, borderRadius: 4, cursor: 'pointer', padding: '0 5px', fontSize: 11, fontWeight: 600, letterSpacing: 0.3, color: theme.textDim, display: 'grid', placeItems: 'center' }}
        onMouseEnter={(e) => { e.currentTarget.style.color = theme.text; e.currentTarget.style.background = theme.panelAlt; }}
        onMouseLeave={(e) => { e.currentTarget.style.color = theme.textDim; e.currentTarget.style.background = 'none'; }}>
        {LANGUAGE_MARKS[locale]}
      </button>
      {open && <LanguageMenuView locale={locale} translate={t} onPick={(option) => { setLocale(option); setOpen(false); }} />}
    </div>
  );
}

interface TopBarProps {
  projectId: string;
  projectName: string;
  canUndo: boolean;
  canRedo: boolean;
  exporting?: boolean;
  exportJobCount?: number;
  onResumeGeneration?: () => Promise<void>;
  onHome?: () => void;
  onRename?: (name: string) => void;
}

export function TopBar({ projectId, projectName, canUndo, canRedo, exporting, exportJobCount = 0, onHome, onRename, onResumeGeneration }: TopBarProps) {
  const t = useT();
  const rtl = RTL_LOCALES.has(getLocale());
  const isMacDesktop = window.openChatCutDesktop?.platform === 'darwin';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(projectName);
  const [mcpOpen, setMcpOpen] = useState(false);
  // The settings dialog (and anything else) can summon the MCP guide through the
  // action registry: the Anthropic pane names this panel as the way in for
  // Claude Code subscribers, so it has to be able to actually open it.
  useEffect(() => bindAction('open-mcp-guide', () => setMcpOpen(true)), []);
  const commit = () => { setEditing(false); if (onRename && draft.trim() && draft.trim() !== projectName) onRename(draft.trim()); };

  return (
    <header className={`cc-topbar cc-window-titlebar${isMacDesktop ? ' cc-window-titlebar--mac' : ''}`} style={{ gridColumn: '1 / -1', gridRow: 1, position: 'relative', height: '100%', display: 'flex', alignItems: 'center', padding: '0 6px', borderBottom: `0.5px solid ${theme.border}`, background: theme.panel, gap: 4 }}>
      <DesktopWindowControls />
      {/* home in a rounded chip + a vertical divider */}
      <button className="cc-tip" data-tip={t('返回工程列表')} aria-label={t('返回工程列表')} onClick={onHome}
        style={{ width: 28, height: 28, background: 'none', border: 'none', borderRadius: 4, cursor: onHome ? 'pointer' : 'default', padding: 0, lineHeight: 0, display: 'grid', placeItems: 'center', color: theme.textDim }}
        onMouseEnter={(e) => { if (onHome) { e.currentTarget.style.color = theme.text; e.currentTarget.style.background = theme.panelAlt; } }}
        onMouseLeave={(e) => { e.currentTarget.style.color = theme.textDim; e.currentTarget.style.background = 'none'; }}>
        <Icon name="home" size={16} />
      </button>
      <span style={{ width: 1, height: 20, background: theme.border, margin: '0 4px' }} />

      {/* center: project title (no collaboration on local single machine, no collaborator users icon)*/}
      {/* In flow, not absolute: an absolutely centered title can sit under the
          action cluster once the Arabic labels widen it (seen at 950px). As a
          flex item with min-width:0 it shrinks and ellipsizes instead of
          overlapping, in both directions. */}
      <div className="cc-topbar-title" style={{ position: 'relative', flex: '1 1 auto', minWidth: 0, display: 'flex', gap: 8, justifyContent: 'center', alignItems: 'center', fontSize: 12, color: theme.text, overflow: 'hidden' }}>
        {editing ? (
          <input autoFocus dir="auto" value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); }}
            style={{ font: 'inherit', fontSize: 14, textAlign: 'center', background: theme.panelAlt, color: theme.text, border: `0.5px solid ${theme.accent}`, borderRadius: 5, padding: '2px 8px', minWidth: 200 }} />
        ) : (
          <span onDoubleClick={() => { if (onRename) { setDraft(projectName); setEditing(true); } }} title={onRename ? t('双击重命名') : undefined} dir="auto" style={{ cursor: onRename ? 'text' : 'default', unicodeBidi: 'plaintext', minWidth: 0 }}><bdi>{projectName}</bdi></span>
        )}
      </div>

      {/* Pinned to the logical end: the class sets a physical margin-left:auto,
          which in RTL pushes the cluster towards the start and leaves a gap at
          the end. Setting both physical margins inline per direction keeps it
          on the end edge in either language. */}
      <div className="cc-topbar-actions" style={rtl ? { marginLeft: 0, marginRight: 'auto' } : { marginLeft: 'auto', marginRight: 0 }}>

      {/* right: undo · redo · shortcuts · history · layout · export · avatar */}
      <TopBarIconButton icon="undo" label={t('撤销')} onClick={() => invokeAction('undo', undefined, 'toolbar')} disabled={!canUndo} />
      <TopBarIconButton icon="redo" label={t('重做')} onClick={() => invokeAction('redo', undefined, 'toolbar')} disabled={!canRedo} />
      <TopBarIconButton icon="keyboard" label={t('编辑快捷键')} onClick={() => invokeAction('keyboard-shortcuts', undefined, 'toolbar')} />
      <TopBarIconButton icon="plug" label={t('外部 Agent 接入 (MCP)')} onClick={() => setMcpOpen(true)} />
      <span id="cc-agent-change-log-slot" style={{ display: 'contents' }} />
      <TopBarIconButton icon="palette" label={t('设计风格(品牌)')} onClick={() => invokeAction('open-design', undefined, 'toolbar')} />
      <SkinPicker />
      <GenerationActivity projectId={projectId} onResume={onResumeGeneration} />
      <TopBarIconButton icon="history" label={t('历史版本')} onClick={() => invokeAction('open-history', undefined, 'toolbar')} />
      {/* self-contained: trigger + popover, global export history, zero props */}
      <ExportHistory />
      <LocaleToggle />
      <TopBarIconButton icon="layoutPanel" label={t('切换面板布局')} onClick={() => invokeAction('toggle-layout', undefined, 'toolbar')} />
      <button onClick={() => invokeAction('open-export', undefined, 'toolbar')}
        className="cc-tip cc-tip-r"
        data-tip={exporting ? t('查看后台导出任务') : t('导出 MP4')}
        aria-label={exporting ? t('查看后台导出任务') : t('导出 MP4')}
        style={{ minWidth: 58, height: 26, background: theme.accent, color: theme.onAccent, border: 'none', borderRadius: 2, padding: '0 8px', fontSize: 12, fontWeight: 600, cursor: 'pointer', marginLeft: 4 }}>
        {exporting ? t('{n} 个导出', { n: Math.max(1, exportJobCount) }) : t('导出')}
      </button>
      <div title={t('账户')} style={{ width: 20, height: 20, borderRadius: '50%', marginLeft: 2, background: 'conic-gradient(from 210deg, #6d6cff, #ff5f9e, #ffb35f, #6d6cff)', flexShrink: 0 }} />
      </div>
      {/* No fallback: a dialog that is still loading shows nothing, exactly as it
          did before it was opened — the same treatment the other overlays get. */}
      <Suspense fallback={null}>
        {mcpOpen && <McpGuideDialog onClose={() => setMcpOpen(false)} />}
      </Suspense>
    </header>
  );
}
