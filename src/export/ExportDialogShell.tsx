import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '../components/icons';
import type { TimelineState } from '../editor/types';
import { useT } from '../i18n/locale';
import { EXPORT_TABS } from './useExportDialogModel';
import type { ExportTab } from './useExportWorkflow';

interface ExportDialogShellProps {
  base: string;
  state: TimelineState;
  onClose: () => void;
  children: ReactNode;
}

function ExportDialogHeader({ base, state, onClose }: Omit<ExportDialogShellProps, 'children'>) {
  const t = useT();
  return (
    <header className="cc-export-header">
      <div>
        <h2 id="cc-export-title">{t('导出')}</h2>
        <p>{base} · <span dir="ltr">{state.width}×{state.height} · {state.fps} fps</span></p>
      </div>
      <button type="button" className="cc-export-close" onClick={onClose} title={t('关闭')}>
        <Icon name="x" size={16} />
      </button>
    </header>
  );
}

// The visual overlay is not a native dialog. Keep keyboard focus and the
// editor's global shortcut dispatcher out of the covered workspace while open.
function exportTabStops(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(
    'button, input, select, textarea, a[href], [tabindex], [contenteditable="true"]',
  )).filter((element) =>
    element.tabIndex >= 0 &&
    !element.matches(':disabled') &&
    !element.closest('[hidden], [inert], [aria-hidden="true"]') &&
    element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility === 'visible',
  );
}

export function ExportDialogShell({ base, state, onClose, children }: ExportDialogShellProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusFirst = () => (exportTabStops(panel)[0] ?? panel).focus({ preventScroll: true });
    const keepFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Node && !panel.contains(event.target)) focusFirst();
    };
    document.addEventListener('focusin', keepFocusIn);
    focusFirst();
    return () => {
      document.removeEventListener('focusin', keepFocusIn);
      if (previous?.isConnected && !panel.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, []);

  const onDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Preserve native button, textarea and select key behavior, but do not let
    // these keys reach the editor's window-level shortcuts (e.g. Tab asks AI).
    event.stopPropagation();
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
    const panel = event.currentTarget;
    const stops = exportTabStops(panel);
    const current = document.activeElement;
    if (stops.length === 0) {
      event.preventDefault();
      panel.focus({ preventScroll: true });
      return;
    }
    const first = stops[0]!;
    const last = stops[stops.length - 1]!;
    if ((current === first && event.shiftKey) || (current === last && !event.shiftKey) ||
        !stops.includes(current as HTMLElement)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus({ preventScroll: true });
    }
  };

  return (
    <div className="cc-export-overlay" onClick={onClose}>
      <div
        ref={panelRef}
        className="cc-export-panel"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cc-export-title"
        onKeyDown={onDialogKeyDown}
        onClick={(event) => event.stopPropagation()}
      >
        <ExportDialogHeader base={base} state={state} onClose={onClose} />
        <div className="cc-export-layout">{children}</div>
      </div>
    </div>
  );
}

interface ExportSidebarProps {
  tab: ExportTab;
  busy: boolean;
  onTabChange: (tab: ExportTab) => void;
}

export function ExportSidebar({ tab, busy, onTabChange }: ExportSidebarProps) {
  const t = useT();
  return (
    <aside className="cc-export-sidebar">
      <span className="cc-export-sidebar-label">{t('输出类型')}</span>
      <div className="cc-export-tabs" role="tablist" aria-label={t('输出类型')}>
        {EXPORT_TABS.map((entry) => (
          <button
            type="button"
            role="tab"
            aria-selected={tab === entry.key}
            aria-controls={`cc-export-content-${entry.key}`}
            id={`cc-export-tab-${entry.key}`}
            key={entry.key}
            className={`cc-export-tab${tab === entry.key ? ' active' : ''}`}
            onClick={() => onTabChange(entry.key)}
            disabled={busy}
          >
            <span className="cc-export-tab-icon"><Icon name={entry.icon} size={15} /></span>
            <span><strong>{t(entry.label)}</strong><small>{entry.summary}</small></span>
          </button>
        ))}
      </div>
    </aside>
  );
}
