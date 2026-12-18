import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { AccountRecord } from '../../shared/types';
import { api } from '../lib/api';
import { formatInrLiveInput, parseInrInputToNumber } from '../lib/format';
import { SwipeToSave } from './SwipeToSave';

export function InsertCardSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [bank, setBank] = useState('');
  const [name, setName] = useState('');
  const [lastFour, setLastFour] = useState('');
  const [network, setNetwork] = useState<NonNullable<AccountRecord['cardNetwork']>>('Visa');
  const [limit, setLimit] = useState('');
  const [outstanding, setOutstanding] = useState('');
  const [statementDay, setStatementDay] = useState('15');
  const [dueDay, setDueDay] = useState('5');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { if (element?.open) element.close(); previous?.focus(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const limitValue = parseInrInputToNumber(limit);
    const dueValue = outstanding ? parseInrInputToNumber(outstanding) : 0;
    const statement = Number(statementDay), due = Number(dueDay);
    if (!bank.trim() || !name.trim() || !/^\d{4}$/.test(lastFour) || !Number.isFinite(limitValue) || limitValue <= 0 ||
      !Number.isFinite(dueValue) || dueValue < 0 || !Number.isInteger(statement) || statement < 1 || statement > 28 ||
      !Number.isInteger(due) || due < 1 || due > 28) {
      setError('Check the card details and billing days (1–28).');
      return;
    }
    setSaving(true); setError('');
    try {
      await api.createAccount({ name: name.trim(), institution: bank.trim(), type: 'CREDIT_CARD', accountMask: lastFour,
        openingBalanceInr: -dueValue, creditLimitInr: limitValue, cardNetwork: network,
        statementDay: statement, dueDay: due, includeInTotals: true });
      onClose();
      await onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to insert card.'); }
    finally { setSaving(false); }
  }

  const input = 'fw-input min-h-11 w-full px-3 text-base';
  return <dialog ref={dialog} className="transaction-sheet bank-account-sheet" aria-labelledby="insert-card-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <form ref={form} onSubmit={submit} className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 id="insert-card-title" className="text-lg font-semibold">Insert card</h2>
        <button type="button" aria-label="Cancel" disabled={saving} onClick={onClose} className="sheet-close"><X size={20}/></button>
      </div>
      <label className="grid gap-1 text-sm">Bank name<input autoFocus required maxLength={120} value={bank} onChange={e => setBank(e.target.value)} className={input}/></label>
      <label className="grid gap-1 text-sm">Card name<input required maxLength={120} value={name} onChange={e => setName(e.target.value)} className={input}/></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid min-w-0 gap-1 text-sm">Last 4 digits<input required inputMode="numeric" maxLength={4} value={lastFour} onChange={e => setLastFour(e.target.value.replace(/\D/g, ''))} className={input}/></label>
        <label className="grid min-w-0 gap-1 text-sm">Network<select value={network} onChange={e => setNetwork(e.target.value as typeof network)} className={input}>
          {(['Visa', 'Mastercard', 'RuPay', 'Amex', 'Other'] as const).map(item => <option key={item}>{item}</option>)}
        </select></label>
      </div>
      <label className="grid gap-1 text-sm">Credit limit (₹)<input required inputMode="decimal" value={limit} onChange={e => setLimit(formatInrLiveInput(e.target.value))} className={input}/></label>
      <label className="grid gap-1 text-sm">Outstanding (₹)<input inputMode="decimal" value={outstanding} onChange={e => setOutstanding(formatInrLiveInput(e.target.value))} placeholder="0" className={input}/></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid min-w-0 gap-1 text-sm">Bill day<input type="number" min={1} max={28} required value={statementDay} onChange={e => setStatementDay(e.target.value)} className={input}/></label>
        <label className="grid min-w-0 gap-1 text-sm">Due day<input type="number" min={1} max={28} required value={dueDay} onChange={e => setDueDay(e.target.value)} className={input}/></label>
      </div>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <SwipeToSave disabled={saving} label="Swipe right to insert card" actionLabel="Insert card" onComplete={() => form.current?.requestSubmit()}/>
    </form>
  </dialog>;
}
