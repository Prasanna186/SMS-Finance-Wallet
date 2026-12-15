import type { BudgetRecord, TransactionRecord } from './types.ts';

export function shiftMonth(month:string, delta:number) {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year,number-1+delta,1)).toISOString().slice(0,7);
}

export function budgetTier(pct:number) {
  return [100,90,80,50].find(tier=>pct>=tier) ?? 0;
}

export function budgetPercent(spent:number, limit:number) {
  return limit > 0 ? Math.floor(spent * 1000 / limit) / 10 : 0;
}

// Carry is derived from the ledger, never written back into a saved base limit.
export function budgetTimeline(budgets:BudgetRecord[], transactions:TransactionRecord[], today:string) {
  const month = today.slice(0,7);
  const plans = new Map(budgets.map(b=>[b.monthKey,b]));
  const expenses = new Map<string,number>();
  for (const tx of transactions) {
    if (tx.type !== 'EXPENSE') continue;
    const key=tx.date.slice(0,7);
    expenses.set(key,(expenses.get(key) ?? 0)+tx.amountPaise);
  }
  const keys = new Set([month,shiftMonth(month,-1),...expenses.keys(),...plans.keys()]);
  for (const b of budgets) {
    if (b.carryOverUnused && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.monthKey)) keys.add(shiftMonth(b.monthKey,1));
  }
  let carry=0;
  return [...keys].filter(k=>k<=month && /^\d{4}-(0[1-9]|1[0-2])$/.test(k)).sort().map(key=>{
    const plan=plans.get(key);
    const base=plan?.totalLimitPaise ?? 0;
    const incoming=carry;
    const limit=base+incoming;
    const spent=expenses.get(key) ?? 0;
    const remaining=limit-spent;
    carry=plan?.carryOverUnused ? Math.max(0,remaining) : 0;
    const [year,m]=key.split('-').map(Number);
    const days=key===month ? new Date(Date.UTC(year,m,0)).getUTCDate()-Number(today.slice(8,10))+1 : 0;
    return {key,base,incoming,limit,spent,remaining,carry,days,
      daily:days ? Math.floor(Math.max(0,remaining)/days) : 0,
      pct:budgetPercent(spent,limit), previousSpent:expenses.get(shiftMonth(key,-1)) ?? 0};
  }).reverse();
}
