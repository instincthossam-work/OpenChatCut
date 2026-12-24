import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n/locale';
import { studioPopoverGeometry } from './studioPopoverGeometry';

interface StudioPopoverProps {
  id: string;
  label: string;
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  children: ReactNode;
}

/** Portal the non-modal Studio so the media pane/RTL adjacent chat cannot clip it. */
export function StudioPopover({ id, label, anchorRef, onClose, children }: StudioPopoverProps) {
  const t = useT();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [bounds, setBounds] = useState<CSSProperties>({ visibility: 'hidden' });
  useLayoutEffect(() => {
    let frame = 0;
    const update = () => {
      const anchor = anchorRef.current?.getBoundingClientRect();
      if (!anchor) return;
      setBounds({
        ...studioPopoverGeometry(anchor, { width: window.innerWidth, height: window.innerHeight },
          document.documentElement.dir === 'rtl'),
        visibility: 'visible',
      });
    };
    const schedule = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(update);
    };
    update();
    const observer = new ResizeObserver(schedule);
    if (anchorRef.current) {
      observer.observe(anchorRef.current);
      if (anchorRef.current.parentElement) observer.observe(anchorRef.current.parentElement);
    }
    const initialFocus = window.requestAnimationFrame(() => closeRef.current?.focus({ preventScroll: true }));
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    return () => {
      window.cancelAnimationFrame(initialFocus);
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [anchorRef]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <div id={id} role="dialog" aria-label={label} className="cc-studio-popover"
      style={{ position: 'fixed', zIndex: 1001, boxSizing: 'border-box',
        background: 'var(--cc-panel-alt)', border: '0.5px solid var(--cc-border)', borderRadius: 6,
        overflowY: 'auto', overflowX: 'hidden', ...bounds }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
      }}>
      <div style={{ position: 'sticky', top: 0, zIndex: 1, display: 'flex', justifyContent: 'flex-end',
        padding: '4px 8px', background: 'var(--cc-panel-alt)' }}>
        <button ref={closeRef} type="button" aria-label={t('关闭')} onClick={onClose}>×</button>
      </div>
      {children}
    </div>,
    document.body,
  );
}
