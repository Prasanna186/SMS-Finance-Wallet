import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { walletDate } from '../../shared/financeEngine';
import type { CategoryRecord } from '../../shared/types';
import { api } from '../lib/api';
import { formatInrLiveInput, parseInrInputToNumber } from '../lib/format';
import { CategoryIcon } from './MobileControls';
import { SwipeToSave } from './SwipeToSave';

export function BudgetCreateSheet({ categories, onClose, onCreated }: {
  categories: CategoryRecord[]; onClose: () => void; onCreated: () => Promise<void>;
}) {
  const expenseCategories = useMemo(() => categories.filter(category => category.kind === 'EXPENSE'), [categories]);
  const [categoryId, setCategoryId] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const categoryButton = useRef<HTMLButtonElement>(null);
  const selected = expenseCategories.find(category => category.id === categoryId);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || saving) return;
      if (expanded) { setExpanded(false); categoryButton.current?.focus(); }
      else onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, expanded, saving]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const limit = parseInrInputToNumber(amount);
    if (!selected || !Number.isFinite(limit) || limit <= 0 || !Number.isSafeInteger(Math.round(limit * 100))) {
      setError('Select a category and enter a valid limit greater than ₹0.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const monthKey = walletDate().slice(0, 7);
      const { budgets } = await api.getBudgets();
      const current = budgets.find(budget => budget.monthKey === monthKey);
      const limits = current?.categoryLimits ?? [];
      if (limits.some(item => item.categoryId === selected.id && item.limitPaise > 0)) {
        setError('This category already has a budget for this month.');
        return;
      }
      const categoryLimits = [
        ...limits.filter(item => item.categoryId !== selected.id).map(item => ({ categoryId: item.categoryId, limitInr: item.limitPaise / 100 })),
        { categoryId: selected.id, limitInr: limit },
      ];
      const allocated = categoryLimits.reduce((sum, item) => sum + Math.round(item.limitInr * 100), 0);
      await api.saveBudget({
        name: current?.name ?? 'Monthly budget', monthKey,
        totalLimitInr: Math.max(current?.totalLimitPaise ?? 0, allocated) / 100,
        carryOverUnused: current?.carryOverUnused ?? false, categoryLimits,
      });
      onClose();
      await onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to set budget.');
    } finally {
      setSaving(false);
    }
  }

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-3" onMouseDown={e => { if (e.target === e.currentTarget && !saving) onClose(); }}>
    <form ref={form} role="dialog" aria-modal="true" aria-labelledby="budget-create-title" onSubmit={submit}
      className="max-h-[min(90dvh,650px)] w-full max-w-sm space-y-3 overflow-y-auto rounded-2xl border border-[var(--fw-border)] bg-[var(--fw-surface)] p-4 text-[var(--fw-text)] shadow-xl">
      <div className="flex items-center justify-between">
        <h2 id="budget-create-title" className="text-base font-semibold">Set budget</h2>
        <button type="button" aria-label="Close" disabled={saving} onClick={onClose} className="rounded-full p-1 text-[var(--fw-secondary)]"><X size={19}/></button>
      </div>
      <div className="space-y-1">
        <span id="budget-category-label" className="block text-xs font-medium">Category</span>
        <button ref={categoryButton} type="button" aria-labelledby="budget-category-label" aria-expanded={expanded} aria-controls="budget-category-options"
          disabled={saving} onClick={() => setExpanded(value => !value)}
          className="fw-input flex min-h-11 w-full items-center gap-2 text-left">
          {selected && <CategoryIcon name={selected.name} color={selected.color}/>}
          <span className="min-w-0 flex-1 truncate">{selected?.name ?? 'Select category'}</span><ChevronDown size={17} className={expanded ? 'rotate-180' : ''}/>
        </button>
        {expanded && <div id="budget-category-options" className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-[var(--fw-border)] p-1">
          {expenseCategories.length === 0 && <p className="p-2 text-xs">No expense categories available.</p>}
          {expenseCategories.map(category => <button key={category.id} type="button" disabled={saving}
            onClick={() => { setCategoryId(category.id); setExpanded(false); setError(''); categoryButton.current?.focus(); }}
            className="flex w-full items-center gap-2 rounded-lg p-1.5 text-left text-sm hover:bg-[var(--fw-secondary-soft)]">
            <CategoryIcon name={category.name} color={category.color}/><span className="flex-1">{category.name}</span>
            {category.id === categoryId && <Check size={16} className="text-[var(--fw-secondary)]"/>}
          </button>)}
        </div>}
      </div>
      <label className="block text-xs font-medium">Limit (₹)
        <input required inputMode="decimal" disabled={saving} className="fw-input mt-1 w-full" value={amount}
          onChange={e => setAmount(formatInrLiveInput(e.target.value))} placeholder="0"/>
      </label>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <SwipeToSave disabled={saving} label="Swipe right to set budget" actionLabel="Set budget" onComplete={() => form.current?.requestSubmit()}/>
    </form>
  </div>;
}
