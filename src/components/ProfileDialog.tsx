import React, { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function ProfileDialog({ title, onClose, busy = false, curved = false, children }: {
  title: string; onClose: () => void; busy?: boolean; curved?: boolean; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} aria-label={title} onCancel={e => { e.preventDefault(); if (!busy) onClose(); }}
    style={{ width: 'min(30rem, calc(100% - 2rem))' }}
    className={`m-auto max-h-[85dvh] border border-slate-400/25 bg-[var(--fw-surface,#fff)] p-0 text-[var(--fw-text)] shadow-xl backdrop:bg-black/45 ${curved ? 'overflow-hidden rounded-[28px]' : 'overflow-y-auto rounded-2xl'}`}>
    <div className={curved ? 'overflow-y-auto' : undefined} style={curved ? { maxHeight: 'calc(85dvh - 2px)', scrollbarWidth: 'none' } : undefined}>
    <div className={`flex items-center justify-between gap-3 border-b border-slate-400/20 ${curved ? 'px-4 py-3' : 'px-5 py-4'}`}>
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      <button type="button" aria-label="Close dialog" disabled={busy} onClick={onClose} className="grid size-10 place-items-center rounded-xl hover:bg-slate-400/15 disabled:opacity-40"><X size={19} /></button>
    </div>
    <div className={curved ? 'p-4' : 'p-5'}>{children}</div>
    </div>
  </dialog>;
}
