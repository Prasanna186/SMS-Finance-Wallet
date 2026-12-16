import { useMemo, useState } from 'react';
import { Store } from 'lucide-react';
import { merchantInsights } from '../../shared/merchantInsights';
import type { CategoryRecord, TransactionRecord } from '../../shared/types';
import { formatInrFromPaise, formatShortDate } from '../lib/format';

export function MerchantExplorer({ transactions, categories, userId, start, end, hidden, dateFormat, inspect }: {
  transactions: TransactionRecord[]; categories: CategoryRecord[]; userId: string; start: string; end: string;
  hidden: boolean; dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD'; inspect: (ids: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'total' | 'count' | 'average'>('total');
  const [expanded, setExpanded] = useState(false);
  const effectiveSort = hidden ? 'count' : sort;
  const insights = useMemo(() => merchantInsights(transactions, categories, userId, start, end), [transactions, categories, userId, start, end]);
  const filtered = insights.filter(m => m.name.toLocaleLowerCase('en-IN').includes(query.trim().toLocaleLowerCase('en-IN')))
    .sort((a, b) => (effectiveSort === 'count' ? b.count - a.count : effectiveSort === 'average' ? b.averagePaise - a.averagePaise : b.totalPaise - a.totalPaise) || a.name.localeCompare(b.name));
  const money = (amount: number) => formatInrFromPaise(amount, hidden);
  return <section className="fw-card space-y-4 p-4 sm:p-6" aria-label="Merchant spending explorer">
    <div className="flex items-center gap-3"><span className="rounded-xl bg-[var(--fw-secondary-soft)] p-2 text-[var(--fw-secondary)]"><Store size={20}/></span>
      <div><h2 className="font-semibold">Merchant spending explorer</h2><p className="text-xs text-[var(--fw-text-muted)]">Expenses in the selected analytics period.</p></div>
    </div>
    <div className="flex flex-wrap gap-2">
      <input aria-label="Search merchants" placeholder="Search merchants" className="fw-input min-h-11 min-w-0 flex-1 px-3 text-sm" value={query} onChange={e => { setQuery(e.target.value); setExpanded(false); }}/>
      <select aria-label="Sort merchants" className="fw-input min-h-11 px-3 text-sm" value={effectiveSort} onChange={e => { setSort(e.target.value as typeof sort); setExpanded(false); }}>
        <option value="total" disabled={hidden}>Total spent</option><option value="count">Purchase count</option><option value="average" disabled={hidden}>Average purchase</option>
      </select>
    </div>
    {!filtered.length && <p className="text-sm text-[var(--fw-text-muted)]">{query ? 'No matching merchants.' : 'No expenses in this period.'}</p>}
    {filtered.slice(0, expanded ? undefined : 8).map(m => <article key={m.key} className="space-y-2 border-t border-[var(--fw-border)] pt-3">
      <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold">{m.name}</h3>
        <p className="text-xs text-[var(--fw-text-muted)]">{m.count} purchases · Last {formatShortDate(m.latestDate, dateFormat)}{m.topCategory ? ` · ${m.topCategory}` : ''}</p></div>
        <strong>{money(m.totalPaise)}</strong></div>
      {!hidden && <div className="h-1.5 overflow-hidden rounded-full bg-[var(--fw-surface-subtle)]" aria-hidden="true"><div className="h-full rounded-full bg-[var(--fw-secondary)]" style={{width: m.sharePct + '%'}}/></div>}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fw-text-muted)]">
        <span>Average {money(m.averagePaise)}{!hidden && ` · ${m.sharePct.toFixed(1)}% of expenses`}</span>
        <button type="button" className="min-h-10 font-medium text-[var(--fw-secondary)] hover:underline" onClick={() => inspect(m.transactionIds)}>View transactions</button>
      </div>
    </article>)}
    {filtered.length > 8 && <button type="button" className="fw-btn-secondary min-h-11 px-4 text-sm" onClick={() => setExpanded(!expanded)}>{expanded ? 'Show fewer' : `Show all ${filtered.length}`}</button>}
    <p className="text-xs text-[var(--fw-text-muted)]">Totals include recorded expenses. Refunds and transfers are excluded.</p>
  </section>;
}
