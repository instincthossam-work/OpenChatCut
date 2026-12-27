import { useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';

/**
 * A native modal keeps the page behind Settings inert and confines assistive
 * technology to the dialog. All close paths still go through the caller's
 * unsaved-changes guard, including native Escape/cancel.
 */
export function settingsTabTarget<T>(focusable: readonly T[], active: T | null, backwards: boolean): T | undefined {
  const first = focusable[0];
  const last = focusable.at(-1);
  if (first === undefined || last === undefined) return undefined;
  if (backwards && active === first) return last;
  if (!backwards && active === last) return first;
  return undefined;
}

export function SettingsModal({ title, style, onRequestClose, children }: {
  title: string;
  style: CSSProperties;
  onRequestClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-settings-initial-focus]')?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  const handleKey = (event: KeyboardEvent<HTMLDialogElement>) => {
    // The timeline's global shortcut dispatcher must not act on Settings keys.
    event.stopPropagation();
    if (event.key === 'Escape' && event.repeat) {
      event.preventDefault(); // holding Escape must not confirm discarding edits
    }
    if (event.key !== 'Tab' || event.defaultPrevented) return;
    const dialog = event.currentTarget;
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
      'button, input, select, textarea, a[href], [tabindex], [contenteditable="true"]',
    )).filter((node) =>
      node.tabIndex >= 0 && !node.matches(':disabled') &&
      !node.closest('[inert]') && node.getClientRects().length > 0 &&
      getComputedStyle(node).visibility !== 'hidden',
    );
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const target = settingsTabTarget(focusable, active, event.shiftKey);
    if (target) {
      event.preventDefault();
      target.focus();
    }
  };

  return (
    <dialog
      ref={ref}
      aria-label={title}
      aria-modal="true"
      style={{ ...style, width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none', margin: 0, border: 0, boxSizing: 'border-box', color: 'inherit' }}
      onMouseDown={(event) => { if (event.target === event.currentTarget) onRequestClose(); }}
      onCancel={(event) => { event.preventDefault(); onRequestClose(); }}
      onKeyDown={handleKey}
    >
      {children}
    </dialog>
  );
}
