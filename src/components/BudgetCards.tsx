import { useEffect, useRef, useState } from 'react';
import type { CategoryRecord, DashboardResponse } from '../../shared/types';
import { walletDate } from '../../shared/financeEngine';
import { changeBudgetCategory } from '../../shared/budgetCategoryChanges';
import { budgetProgressClip, budgetProgressGradient, budgetRiskLevel } from '../../shared/budgetProgressGradient';
import { api } from '../lib/api';
import { formatInrFromPaise } from '../lib/format';
import { BudgetCreateSheet } from './BudgetCreateSheet';
import { CategoryIcon, SwipeRow } from './MobileControls';

type BudgetRow = DashboardResponse['budgetUtilization']['categoryBreakdown'][number];

function DeleteBudgetDialog({ budget, onClose, onDeleted }: {
  budget: BudgetRow; onClose: () => void; onDeleted: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { if (element?.open) element.close(); previous?.focus(); };
  }, []);

  async function remove() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const { budgets } = await api.getBudgets();
      const current = budgets.find(item => item.monthKey === walletDate().slice(0, 7));
      if (!current?.categoryLimits.some(item => item.categoryId === budget.categoryId)) throw new Error('Budget no longer exists.');
      const change = changeBudgetCategory(current, budget.categoryId, null);
      if (change.removeBudget) await api.deleteBudget(current.id);
      else await api.saveBudget({ name: current.name, monthKey: current.monthKey,
        totalLimitInr: change.totalLimitPaise / 100, carryOverUnused: current.carryOverUnused,
        categoryLimits: change.categoryLimits.map(item => ({ categoryId: item.categoryId, limitInr: item.limitPaise / 100 })) });
      onClose();
      await onDeleted();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to delete budget.'); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} className="transaction-sheet budget-delete-dialog" aria-labelledby="delete-budget-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="mx-auto max-w-[17rem] space-y-3 text-sm">
      <h2 id="delete-budget-title" className="font-semibold">Delete {budget.categoryName} budget?</h2>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" autoFocus disabled={busy} onClick={onClose} className="fw-btn-secondary px-3 py-1.5 text-xs">No</button>
        <button type="button" disabled={busy} onClick={() => void remove()} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs text-white">{busy ? 'Deleting…' : 'Yes'}</button>
      </div>
    </div>
  </dialog>;
}

export function BudgetCards({ budgets, categories, hideBalances, onUpdated }: {
  budgets: DashboardResponse['budgetUtilization']['categoryBreakdown']; hideBalances: boolean;
  categories: CategoryRecord[]; onUpdated: () => Promise<void>;
}) {
  const [panel, setPanel] = useState<{ kind: 'edit' | 'delete'; budget: BudgetRow } | null>(null);
  const money = (amount: number) => formatInrFromPaise(amount, hideBalances);
  return <><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
    {budgets.map(budget => {
      const actualPercent = budget.limitPaise > 0 ? budget.spentPaise / budget.limitPaise * 100 : 0;
      const percent = Math.round(actualPercent);
      const risk = budgetRiskLevel(actualPercent);
      return <div key={budget.categoryId} className="overflow-hidden rounded-2xl border border-[var(--fw-border)]">
        <SwipeRow compact reverseActions disabled={!!panel} label={budget.categoryName + ' budget'}
          edit={() => setPanel({ kind: 'edit', budget })} remove={() => setPanel({ kind: 'delete', budget })}>
      <article className="space-y-2.5 bg-[var(--fw-surface)] p-3 text-[var(--fw-text)]">
        <div className="flex items-center gap-2">
          <CategoryIcon name={budget.categoryName} color={budget.color}/>
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{budget.categoryName}</h2>
          <span className="text-xs font-semibold text-[var(--fw-secondary)]">{percent}%</span>
        </div>
        <div className="flex flex-wrap justify-between gap-1 text-xs"><span>{money(budget.spentPaise)} spent</span><span>Limit {money(budget.limitPaise)}</span></div>
        <div role="progressbar" aria-label={budget.categoryName + ' budget used'} aria-valuenow={Math.min(100, Math.max(0, percent))}
          className="h-2 overflow-hidden rounded-full bg-[var(--fw-surface-subtle)]">
          <div className="h-full w-full"
            style={{ backgroundImage: budgetProgressGradient, clipPath: budgetProgressClip(actualPercent) }}/>
        </div>
        <div className="flex items-center justify-between gap-2 text-xs">
          <p className="text-[var(--fw-text-muted)]">{money(Math.abs(budget.remainingPaise))} {budget.remainingPaise < 0 ? 'over limit' : 'remaining'}</p>
          <span className={'shrink-0 font-semibold ' + (risk === 'safe' ? 'text-green-700 dark:text-green-400' :
            risk === 'moderate' ? 'text-yellow-700 dark:text-yellow-400' : 'text-red-700 dark:text-red-400')}>
            {risk === 'safe' ? 'Safe' : risk === 'moderate' ? 'Moderate risk' : 'High risk'}
          </span>
        </div>
      </article></SwipeRow></div>;
    })}
  </div>
    {panel?.kind === 'edit' && <BudgetCreateSheet categories={categories} editing={panel.budget}
      onClose={() => setPanel(null)} onCreated={onUpdated}/>}
    {panel?.kind === 'delete' && <DeleteBudgetDialog budget={panel.budget} onClose={() => setPanel(null)} onDeleted={onUpdated}/>}
  </>;
}
