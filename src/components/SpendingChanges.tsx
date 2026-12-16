import { useMemo } from 'react';
import { ArrowDownRight, ArrowUpRight, Sparkles } from 'lucide-react';
import type { CategoryRecord, TransactionRecord } from '../../shared/types';
import { spendingChanges } from '../../shared/spendingInsights';
import { walletDate } from '../../shared/financeEngine';
import { formatInrFromPaise } from '../lib/format';

interface Props {
  transactions: TransactionRecord[];
  categories: CategoryRecord[];
  userId: string;
  hidden: boolean;
  inspect: (ids: string[]) => void;
}

export function SpendingChanges({transactions, categories, userId, hidden, inspect}: Props) {
  const today = walletDate();
  const changes = useMemo(() => spendingChanges(transactions, categories, userId, today), [transactions, categories, userId, today]);
  const money = (n: number) => formatInrFromPaise(n, hidden);
  return <section className="fw-card space-y-4 p-4 sm:p-6">
    <div className="flex items-start gap-3">
      <span className="rounded-xl bg-blue-500/10 p-2 text-blue-600 dark:text-blue-300"><Sparkles className="h-5 w-5"/></span>
      <div><h2 className="font-display text-base font-semibold">Smart spending insights</h2>
        <p className="text-xs opacity-75">Month-to-date category changes compared with the same days in up to three previous months.</p></div>
    </div>
    {changes.length === 0 ? <p className="text-sm opacity-75">No significant changes found yet. Insights need at least two previous months with recorded expenses.</p>
      : <div className="grid gap-3 md:grid-cols-2">{changes.map(change => {
        const up = change.currentPaise > change.averagePaise;
        const Icon = up ? ArrowUpRight : ArrowDownRight;
        const pct = change.changePct === null ? 'New spending' : `${Math.abs(Math.round(change.changePct))}% ${up ? 'higher' : 'lower'}`;
        return <article key={change.categoryId} className="space-y-2 rounded-2xl border border-slate-400/25 p-4">
          <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{change.categoryName}</h3>
            {!hidden && <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs ${up?'bg-amber-500/15 text-amber-700 dark:text-amber-300':'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'}`}><Icon className="h-3.5 w-3.5"/>{pct}</span>}
          </div>
          <p className="text-sm">This month <strong>{money(change.currentPaise)}</strong></p>
          <p className="text-xs opacity-75">Prior {change.comparisonMonths}-month average · {money(change.averagePaise)}</p>
          {change.transactionIds.length > 0 && <button type="button" className="fw-btn-secondary min-h-9 px-3 text-xs" onClick={()=>inspect(change.transactionIds)}>View transactions</button>}
        </article>;
      })}</div>}
    <p className="text-xs opacity-65">Uses recorded expenses and split categories. Refunds and transfers are excluded. Changes appear from ₹500 and 25%, or ₹500 of new spending.</p>
  </section>;
}
