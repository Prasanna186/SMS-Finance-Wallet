import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { walletDate } from '../../shared/financeEngine';
import { changeBudgetCategory } from '../../shared/budgetCategoryChanges';
import type { CategoryRecord } from '../../shared/types';
import { api } from '../lib/api';
import { formatInrLiveInput, parseInrInputToNumber } from '../lib/format';
import { CategoryIcon } from './MobileControls';
import { SwipeToSave } from './SwipeToSave';

export function BudgetCreateSheet({ categories, onClose, onCreated, editing }: {
  categories: CategoryRecord[]; onClose: () => void; onCreated: () => Promise<void>;
  editing?: { categoryId: string; limitPaise: number };
}) {
  const expenseCategories = useMemo(() => categories.filter(category => category.kind === 'EXPENSE'), [categories]);
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? '');
  const [expanded, setExpanded] = useState(false);
  const [amount, setAmount] = useState(() => editing ? formatInrLiveInput(String(editing.limitPaise / 100)) : '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const categoryButton = useRef<HTMLButtonElement>(null);
  const selected = expenseCategories.find(category => category.id === categoryId);

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { if (element?.open) element.close(); previous?.focus(); };
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || saving) return;
      event.preventDefault();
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
      if (editing && (!current || !limits.some(item => item.categoryId === selected.id))) {
        setError('Budget no longer exists.');
        return;
      }
      if (!editing && limits.some(item => item.categoryId === selected.id && item.limitPaise > 0)) {
        setError('This category already has a budget for this month.');
        return;
      }
      const categoryLimits = [
        ...limits.filter(item => item.categoryId !== selected.id).map(item => ({ categoryId: item.categoryId, limitInr: item.limitPaise / 100 })),
        { categoryId: selected.id, limitInr: limit },
      ];
      const allocated = categoryLimits.reduce((sum, item) => sum + Math.round(item.limitInr * 100), 0);
      const updatedTotal = editing && current
        ? changeBudgetCategory(current, selected.id, Math.round(limit * 100)).totalLimitPaise
        : Math.max(current?.totalLimitPaise ?? 0, allocated);
      await api.saveBudget({
        name: current?.name ?? 'Monthly budget', monthKey,
        totalLimitInr: updatedTotal / 100,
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

  return <dialog ref={dialog} className="transaction-sheet budget-create-sheet" aria-labelledby="budget-create-title"
    onCancel={event => {
      event.preventDefault();
      if (saving) return;
      if (expanded) { setExpanded(false); categoryButton.current?.focus(); }
      else onClose();
    }}
    onClick={event => {
      if (event.target !== event.currentTarget || saving) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
    }}>
    <form ref={form} onSubmit={submit} className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="budget-create-title" className="text-lg font-semibold">{editing ? 'Edit budget' : 'Set budget'}</h2>
        <button type="button" aria-label="Cancel budget" disabled={saving} onClick={onClose} className="sheet-close"><X size={20}/></button>
      </div>
      <div className="space-y-1.5">
        <span id="budget-category-label" className="block text-sm font-medium">Category</span>
        <button ref={categoryButton} type="button" aria-labelledby="budget-category-label budget-category-value" aria-expanded={expanded} aria-controls="budget-category-options"
          disabled={saving || !!editing} onClick={() => setExpanded(value => !value)}
          className="fw-input flex min-h-12 w-full items-center gap-2.5 px-3 text-left text-sm">
          {selected && <CategoryIcon name={selected.name} color={selected.color}/>}
          <span id="budget-category-value" className="min-w-0 flex-1 truncate">{selected?.name ?? 'Select category'}</span><ChevronDown size={18} className={'shrink-0 text-[var(--fw-secondary)] ' + (expanded ? 'rotate-180' : '')}/>
        </button>
        {expanded && <div id="budget-category-options" className="max-h-[min(12rem,30dvh)] space-y-1 overflow-y-auto overscroll-contain rounded-xl border border-[var(--fw-border)] p-1">
          {expenseCategories.length === 0 && <p className="p-2 text-xs">No expense categories available.</p>}
          {expenseCategories.map(category => <button key={category.id} type="button" disabled={saving}
            onClick={() => { setCategoryId(category.id); setExpanded(false); setError(''); categoryButton.current?.focus(); }}
            aria-pressed={category.id === categoryId}
            className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm hover:bg-[var(--fw-secondary-soft)]">
            <CategoryIcon name={category.name} color={category.color}/><span className="flex-1">{category.name}</span>
            {category.id === categoryId && <Check size={16} className="text-[var(--fw-secondary)]"/>}
          </button>)}
        </div>}
      </div>
      <label className="block text-sm font-medium">Limit (₹)
        <input required inputMode="decimal" disabled={saving} className="fw-input mt-1.5 block min-h-12 w-full px-3 text-base" value={amount}
          onChange={e => setAmount(formatInrLiveInput(e.target.value))} placeholder="0"/>
      </label>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <div className="transaction-sheet-footer transaction-swipe-footer justify-center">
        <SwipeToSave disabled={saving} label={editing ? 'Swipe right to save changes' : 'Swipe right to set budget'}
          actionLabel={editing ? 'Save changes' : 'Set budget'} onComplete={() => form.current?.requestSubmit()}/>
      </div>
    </form>
  </dialog>;
}
