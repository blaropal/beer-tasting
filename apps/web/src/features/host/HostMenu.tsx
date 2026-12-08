import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

type Item = { label: string; detail?: string; onSelect: () => void };

/**
 * A small ☰ menu in the dashboard header for rarely used host options, so
 * they stay out of sight on the shared screen. Closes on selection, Escape
 * or a click outside; focus goes back to the menu button.
 */
export function HostMenu({ items }: { items: Item[] }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={t('host.menu')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 w-10 items-center justify-center text-muted hover:text-text"
      >
        <svg viewBox="0 0 20 20" aria-hidden="true" className="h-5 w-5">
          <path d="M3 5.5h14M3 10h14M3 14.5h14" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-1 flex min-w-56 flex-col border border-border bg-bg py-1"
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                // Focus the menu button first, so a dialog opened by the item
                // hands focus back to something that still exists.
                buttonRef.current?.focus();
                item.onSelect();
              }}
              className="flex min-h-11 items-center justify-between gap-4 px-4 text-left hover:bg-surface focus-visible:bg-surface"
            >
              {item.label}
              {item.detail && <span className="font-mono text-sm text-faint">{item.detail}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
