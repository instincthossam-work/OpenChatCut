import { useState } from 'react';
import { theme } from '../../theme';
import { useT } from '../../i18n/locale';
import { tCount } from '../../i18n/count';
import { ChatMessage } from './ChatMessage';
import type { DisplayMessage } from '../../agent/agent-session';

const GREEN = theme.success;

// Collapsed row for a run of same-name tool calls: "● edit_gap · 20 times ▸".
// Click to expand the individual rows (each keeps its own arg summary). Mirrors
// the single tool-row look in ChatMessage so the collapsed/expanded states match.
export function ToolGroupRow({ name, items, onOpenSettings }: { name: string; items: { msg: DisplayMessage; index: number }[]; onOpenSettings?: ((route?: string) => void) | null }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const anyError = items.some(({ msg }) => {
    const r = msg.tool?.result as Record<string, unknown> | undefined;
    return !!r && 'error' in r;
  });
  return (
    <div style={{ margin: '9px 0' }}>
      <button
        onClick={() => setOpen((o) => !o)}
        title={open ? t('收起') : t('展开全部')}
        style={{ display: 'flex', alignItems: 'center', gap: 9, background: 'none', border: 'none', cursor: 'pointer', color: theme.textDim, fontSize: 12.5, padding: 0, textAlign: 'start' }}
      >
        <span style={{ width: 7, height: 7, borderRadius: '50%', background: anyError ? theme.danger : GREEN, flexShrink: 0 }} />
        <span style={{ fontFamily: 'Geist Mono, ui-monospace, SFMono-Regular, Menlo, monospace', letterSpacing: 0.2 }}>{name}</span>
        <span style={{ opacity: 0.8 }}>· {tCount('{n} 次', items.length)}</span>
        <span style={{ fontSize: 9, opacity: 0.7 }}>{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div style={{ marginInlineStart: 3, paddingInlineStart: 9, borderInlineStart: `0.5px solid ${theme.border}` }}>
          {items.map(({ msg, index }) => (
            <ChatMessage key={index} msg={msg} onOpenSettings={onOpenSettings} />
          ))}
        </div>
      )}
    </div>
  );
}
