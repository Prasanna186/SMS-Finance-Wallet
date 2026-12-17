import { useEffect, useRef, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { AccountRecord } from '../../shared/types';
import { api } from '../lib/api';
import { BankLogo, bankLogoFromVariant } from './BankLogo';

export function HomeAccountCard({ account, balance, onOpen, onEdit, onDelete }: {
  account: AccountRecord; balance: string; onOpen: () => void; onEdit: () => void; onDelete: () => void;
}) {
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const [offset, setOffset] = useState(0);
  const reset = () => { pointer.current = null; setOffset(0); };
  return <button type="button" onClick={() => {
      if (suppressClick.current) { suppressClick.current = false; return; }
      onOpen();
    }}
    onKeyDown={event => {
      if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        event.preventDefault();
        if (event.key === 'ArrowUp') onEdit(); else onDelete();
      }
    }}
    onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return;
      suppressClick.current = false;
      pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      const start = pointer.current;
      if (!start || start.id !== event.pointerId) return;
      const dx = event.clientX - start.x, dy = event.clientY - start.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 8) suppressClick.current = true;
      if (Math.abs(dy) > Math.abs(dx) * 1.3) setOffset(Math.max(-12, Math.min(12, dy / 3)));
    }}
    onPointerUp={event => {
      const start = pointer.current;
      if (!start || start.id !== event.pointerId) return;
      const dx = event.clientX - start.x, dy = event.clientY - start.y;
      reset();
      if (Math.abs(dy) < 40 || Math.abs(dy) <= Math.abs(dx) * 1.3) return;
      suppressClick.current = true;
      if (dy < 0) onEdit(); else onDelete();
    }}
    onPointerCancel={reset} onLostPointerCapture={reset}
    title="Swipe up to edit or down to delete"
    aria-label={account.name + ', ' + balance + '. Swipe up to edit or down to delete.'}
    style={{
      touchAction: 'pan-x',
      transform: 'translateY(' + offset + 'px)',
      ...(account.cardColor && /^#[0-9a-f]{6}$/i.test(account.cardColor) ? { borderLeftColor: account.cardColor, borderLeftWidth: 3 } : {}),
    }}
    className="relative flex min-w-[108px] max-w-[150px] shrink-0 select-none items-center gap-1.5 rounded-lg border border-[var(--fw-border)] bg-[var(--fw-surface)] px-1.5 py-1.5 text-left hover:bg-[var(--fw-surface-subtle)]">
    {Math.abs(offset) > 5
      ? <span className="grid h-6 w-6 shrink-0 place-items-center">{offset < 0 ? <Pencil size={17}/> : <Trash2 size={17} className="text-red-600"/>}</span>
      : <BankLogo slug={bankLogoFromVariant(account.cardVariant, account.institution)?.slug} size={24}/>}
    <span className="min-w-0">
      <span className="block truncate text-[11px] font-semibold leading-4 text-[var(--fw-text)]">{account.name}</span>
      <span className="block truncate text-[11px] leading-4 text-[var(--fw-text-muted)]">{balance}</span>
    </span>
  </button>;
}

export function DeleteAccountDialog({ account, onClose, onDeleted }: {
  account: AccountRecord; onClose: () => void; onDeleted: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);
  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api.deleteAccountById(account.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove the account.');
      setBusy(false);
      return;
    }
    onDeleted();
  }
  return <dialog ref={dialog} className="transaction-sheet account-confirm-dialog" aria-labelledby="delete-account-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h2 id="delete-account-title" className="text-sm font-semibold">Delete account?</h2>
    <p className="mt-0.5 break-words text-xs text-[var(--fw-text-muted)]">{account.name}</p>
    <p className="text-[10px] text-[var(--fw-text-muted)]">Restorable from Archived Accounts.</p>
    {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
    <div className="mt-2 flex justify-end gap-1.5">
      <button type="button" autoFocus disabled={busy} onClick={onClose} className="fw-btn-secondary min-h-7 px-2.5 text-[11px]">No</button>
      <button type="button" disabled={busy} onClick={() => void confirm()} className="min-h-7 rounded-md bg-red-600 px-2.5 text-[11px] font-semibold text-white">{busy ? 'Removing…' : 'Yes'}</button>
    </div>
  </dialog>;
}
