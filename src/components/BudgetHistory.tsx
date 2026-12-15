import { useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { budgetTimeline, shiftMonth } from '../../shared/monthlyBudget.ts';
import { getExpenseCategoryBreakdown } from '../../shared/financeEngine.ts';
import type { CategoryRecord, BudgetRecord, TransactionRecord } from '../../shared/types.ts';
import { formatInrFromPaise } from '../lib/format.ts';

function label(key:string) {
  return new Date(key+'-01T00:00:00Z').toLocaleDateString('en-IN',{month:'short',year:'numeric',timeZone:'UTC'});
}

export function BudgetHistory({categories,budgets,transactions,today,hidden}:{
  categories:CategoryRecord[];budgets:BudgetRecord[];transactions:TransactionRecord[];today:string;hidden:boolean;
}) {
  const rows=useMemo(()=>budgetTimeline(budgets,transactions,today),[budgets,transactions,today]);
  const [selected,setSelected]=useState('');
  const row=rows.find(r=>r.key===selected) ?? rows[0];
  const current=row.key===today.slice(0,7);
  const money=(value:number)=>formatInrFromPaise(value,hidden);
  const delta=row.spent-row.previousSpent;
  const breakdown = useMemo(()=>{
    if (current) return [];
    const amounts = getExpenseCategoryBreakdown(transactions.filter(tx=>tx.date.startsWith(row.key)),categories);
    const limits = budgets.find(b=>b.monthKey===row.key)?.categoryLimits ?? [];
    const ids = new Set([...amounts.keys(),...limits.map(c=>c.categoryId)]);
    return [...ids].map(id=>({
      id,name:categories.find(c=>c.id===id)?.name ?? 'Uncategorized',
      spent:amounts.get(id) ?? 0,limit:limits.find(c=>c.categoryId===id)?.limitPaise,
    })).sort((a,b)=>b.spent-a.spent);
  },[current,row.key,transactions,categories,budgets]);
  const previous=label(shiftMonth(row.key,-1));
  return <section className="fw-card space-y-4 p-4 sm:p-5" aria-label="Budget history">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-semibold"><CalendarDays size={18}/> Monthly review</h2>
      <select aria-label="Budget history month" className="fw-input w-auto max-w-full px-3 py-2 text-sm"
        value={row.key} onChange={e=>setSelected(e.target.value)}>
        {rows.map(r=><option key={r.key} value={r.key}>{label(r.key)}</option>)}
      </select>
    </div>
    <div className="grid grid-cols-2 gap-2 sm:gap-4">
      <div className="rounded-2xl bg-blue-50 p-3 text-blue-950 dark:bg-blue-950 dark:text-blue-100">
        <p className="text-xs">{current?'Available per day':'Total spent'}</p>
        <strong className="my-1 block break-words text-xl">{current ? (row.limit ? money(row.daily) : '—') : money(row.spent)}</strong>
        <p className="text-xs">{current?row.days+' days incl. today':label(row.key)}</p>
      </div>
      <div className="rounded-2xl bg-slate-100 p-3 dark:bg-slate-800">
        <p className="text-xs">{!row.limit?'No limit':row.remaining<0?'Over budget':'Remaining'}</p>
        <strong className="my-1 block break-words text-xl">{row.limit?money(Math.abs(row.remaining)):'—'}</strong>
        <p className="text-xs">{row.limit?row.pct+'% used':'Set a monthly limit'}</p>
      </div>
    </div>
    <div className="space-y-2 text-sm">
      <div className="flex justify-between gap-2"><span>Spent {current?'so far':'in '+label(row.key)}</span><strong>{money(row.spent)}</strong></div>
      {row.limit>0 && <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" role="progressbar" aria-label="Selected month spending" aria-valuenow={Math.min(100,row.pct)}>
        <div className={'h-full rounded-full '+(row.pct>=90?'bg-rose-500':row.pct>=70?'bg-amber-500':'bg-emerald-500')} style={{width:Math.min(row.pct,100)+'%'}}/>
      </div>}
      <div className="flex justify-between gap-2 text-xs"><span>Budget {row.incoming>0?'including rollover':''}</span><span>{row.limit?money(row.limit):'—'}</span></div>
      {row.incoming>0 && <p className="text-xs">Base {money(row.base)} + {money(row.incoming)} from {previous}</p>}
      {row.carry>0 && <p className="text-xs">{current?'Projected rollover':'Rolled forward'} · {money(row.carry)}</p>}
    </div>
    <div className="border-t border-slate-400/20 pt-3 text-xs">
      <div className="flex justify-between gap-2"><span>{previous} · full month</span><strong>{money(row.previousSpent)}</strong></div>
      {!hidden && <p className="mt-1 text-slate-500 dark:text-slate-300">{!delta?'Same spending':money(Math.abs(delta))+(delta>0?' more':' less')} than the full month of {previous}.</p>}
      {!!breakdown.length && <details className="mt-3">
        <summary className="cursor-pointer py-2 font-semibold">{label(row.key)} categories</summary>
        {breakdown.map(c=><div key={c.id} className="flex flex-wrap justify-between gap-2 border-t border-slate-400/20 py-2">
          <span>{c.name}</span><span>{money(c.spent)}{c.limit ? ' of '+money(c.limit) : ''}</span>
        </div>)}
      </details>}
      {!current && <button className="mt-3 font-semibold text-blue-600 dark:text-blue-400" onClick={()=>setSelected('')}>Back to this month</button>}
    </div>
  </section>;
}
