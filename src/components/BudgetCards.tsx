import type { DashboardResponse } from '../../shared/types';
import { budgetProgressColor } from '../../shared/budgetProgressColor';
import { formatInrFromPaise } from '../lib/format';
import { CategoryIcon } from './MobileControls';

export function BudgetCards({ budgets, hideBalances }: {
  budgets: DashboardResponse['budgetUtilization']['categoryBreakdown']; hideBalances: boolean;
}) {
  const money = (amount: number) => formatInrFromPaise(amount, hideBalances);
  return <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
    {budgets.map(budget => {
      const actualPercent = budget.limitPaise > 0 ? budget.spentPaise / budget.limitPaise * 100 : 0;
      const percent = Math.round(actualPercent);
      const progressColor = budgetProgressColor(actualPercent);
      return <article key={budget.categoryId} className="space-y-2.5 rounded-2xl border border-[var(--fw-border)] bg-[var(--fw-surface)] p-3 text-[var(--fw-text)]">
        <div className="flex items-center gap-2">
          <CategoryIcon name={budget.categoryName} color={budget.color}/>
          <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">{budget.categoryName}</h2>
          <span className="text-xs font-semibold text-[var(--fw-secondary)]">{percent}%</span>
        </div>
        <div className="flex flex-wrap justify-between gap-1 text-xs"><span>{money(budget.spentPaise)} spent</span><span>Limit {money(budget.limitPaise)}</span></div>
        <div role="progressbar" aria-label={budget.categoryName + ' budget used'} aria-valuenow={Math.min(100, Math.max(0, percent))}
          className="h-2 overflow-hidden rounded-full bg-[var(--fw-surface-subtle)]">
          <div className="h-full rounded-full"
            style={{ width: Math.min(100, Math.max(0, actualPercent)) + '%', backgroundColor: progressColor }}/>
        </div>
        <p className="text-xs text-[var(--fw-text-muted)]">{money(Math.abs(budget.remainingPaise))} {budget.remainingPaise < 0 ? 'over limit' : 'remaining'}</p>
      </article>;
    })}
  </div>;
}
