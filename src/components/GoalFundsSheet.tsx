import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { AccountRecord, SavingsGoalRecord } from '../../shared/types';
import { walletDate } from '../../shared/financeEngine';
import { GOAL_PAYMENT_METHODS } from '../../shared/savings';
import { formatGoalAmountInput, parseGoalAmount } from '../../shared/goalAmount';
import { TransactionTimeInput } from './TransactionTimeInput';
import { SwipeToSave } from './SwipeToSave';
import { api } from '../lib/api';

export function GoalFundsSheet({ goal, accounts, onClose, onAdd }: {
  goal: SavingsGoalRecord; accounts: AccountRecord[]; onClose: () => void;
  onAdd: (payload: Parameters<typeof api.contributeGoal>[1]) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const sources = accounts.filter(a => !a.archived && a.type !== 'CREDIT_CARD');
  const [amount, setAmount] = useState('');
  const [account, setAccount] = useState(sources[0]?.id ?? '');
  const [date, setDate] = useState(walletDate());
  const [time, setTime] = useState(() => new Date().toTimeString().slice(0, 5));
  const [method, setMethod] = useState<string>(GOAL_PAYMENT_METHODS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { if (element?.open) element.close(); previous?.focus(); };
  }, []);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const amountInr = parseGoalAmount(amount);
    if (!Number.isFinite(amountInr) || amountInr <= 0 || Math.round(amountInr * 100) > goal.targetAmountPaise - goal.savedAmountPaise) {
      setError('Enter an amount within the remaining goal balance.'); return;
    }
    if (!account || !time) { setError('Select an account and time.'); return; }
    setError(''); setBusy(true);
    try { await onAdd({ amountInr, accountId: account, date, time, paymentMethod: method, note: 'Goal contribution' }); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to add funds.'); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="transaction-sheet transaction-form-sheet" aria-labelledby="goal-funds-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="transaction-form-content">
      <div className="transaction-sheet-header">
        <h2 id="goal-funds-title" className="text-lg font-semibold">Add funds</h2>
        <button type="button" className="sheet-close" aria-label="Cancel adding funds" disabled={busy} onClick={onClose}><X size={20}/></button>
      </div>
      <form ref={form} onSubmit={submit} className="space-y-4">
        <p className="text-sm font-medium text-[var(--fw-text)]">{goal.name}</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="min-w-0 text-xs font-medium">Amount (₹)
            <input required inputMode="decimal" value={amount} placeholder="0.00" onChange={e => {
              const next = formatGoalAmountInput(e.target.value); if (next !== null) setAmount(next);
            }} className="fw-input mt-1 block min-h-11 w-full px-2 text-sm"/>
          </label>
          <label className="min-w-0 text-xs font-medium">Account
            <select required value={account} onChange={e => setAccount(e.target.value)} className="fw-input mt-1 block min-h-11 w-full px-2 text-sm">
              <option value="">Select account</option>
              {sources.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3">
          <label className="min-w-0 text-xs font-medium">Date
            <input required type="date" max={walletDate()} value={date} onChange={e => setDate(e.target.value)}
              className="fw-input mt-1 block min-h-11 w-full px-1 text-xs"/>
          </label>
          <TransactionTimeInput compact value={time} onChange={setTime}/>
        </div>
        <label className="block text-xs font-medium">Payment method
          <select value={method} onChange={e => setMethod(e.target.value)} className="fw-input mt-1 block min-h-11 w-full px-2 text-sm">
            {GOAL_PAYMENT_METHODS.map(m => <option key={m}>{m}</option>)}
          </select>
        </label>
        <p className="text-xs text-[var(--fw-text-muted)]">Records money set aside for this goal. Account balances stay unchanged.</p>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        <div className="transaction-sheet-footer transaction-swipe-footer">
          <SwipeToSave disabled={busy} label="Swipe right to add funds" actionLabel="Add funds" onComplete={() => form.current?.requestSubmit()}/>
        </div>
      </form>
    </div>
  </dialog>;
}
