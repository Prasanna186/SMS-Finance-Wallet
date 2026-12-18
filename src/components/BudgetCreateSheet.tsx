import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { walletDate } from '../../shared/financeEngine';
import { api } from '../lib/api';
import { formatInrLiveInput, parseInrInputToNumber } from '../lib/format';
import { SwipeToSave } from './SwipeToSave';

export function BudgetCreateSheet({ onClose, onCreated }: { onClose: () => void; onCreated: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [month, setMonth] = useState(() => walletDate().slice(0, 7));
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !saving) onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, saving]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const limit = parseInrInputToNumber(amount);
    if (!name.trim() || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !Number.isFinite(limit) || limit <= 0) {
      setError('Enter a name, valid month and amount greater than zero.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const { budgets } = await api.getBudgets();
      if (budgets.some(budget => budget.monthKey === month)) {
        setError('A budget already exists for this month. Choose another month.');
        return;
      }
      await api.saveBudget({ name: name.trim(), monthKey: month, totalLimitInr: limit, carryOverUnused: false, categoryLimits: [] });
      await onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create budget.');
    } finally {
      setSaving(false);
    }
  }

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-3" onMouseDown={e => { if (e.target === e.currentTarget && !saving) onClose(); }}>
    <form ref={form} role="dialog" aria-modal="true" aria-labelledby="budget-create-title" onSubmit={submit}
      className="w-full max-w-sm space-y-3 rounded-2xl border border-[var(--fw-border)] bg-[var(--fw-surface)] p-4 text-[var(--fw-text)] shadow-xl">
      <div className="flex items-center justify-between">
        <h2 id="budget-create-title" className="text-base font-semibold">Add budget</h2>
        <button type="button" aria-label="Close" disabled={saving} onClick={onClose} className="rounded-full p-1"><X size={19}/></button>
      </div>
      <label className="block text-xs">Budget name
        <input autoFocus required maxLength={120} className="fw-input mt-1 w-full" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Monthly budget"/>
      </label>
      <label className="block text-xs">Month
        <input required type="month" className="fw-input mt-1 w-full" value={month} onChange={e => setMonth(e.target.value)}/>
      </label>
      <label className="block text-xs">Budget amount (₹)
        <input required inputMode="decimal" className="fw-input mt-1 w-full" value={amount} onChange={e => setAmount(formatInrLiveInput(e.target.value))} placeholder="0"/>
      </label>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <SwipeToSave disabled={saving} label="Swipe right to add budget" actionLabel="Add budget" onComplete={() => form.current?.requestSubmit()}/>
    </form>
  </div>;
}
