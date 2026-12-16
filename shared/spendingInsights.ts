import type { CategoryRecord, TransactionRecord } from './types';

export interface SpendingChange {
  categoryId: string;
  categoryName: string;
  currentPaise: number;
  averagePaise: number;
  changePct: number | null;
  comparisonMonths: number;
  transactionIds: string[];
}

/** Compare equal elapsed calendar days in the current and previous three months. */
export function spendingChanges(
  transactions: TransactionRecord[], categories: CategoryRecord[], userId: string, today: string
): SpendingChange[] {
  const [year, month, day] = today.split('-').map(Number);
  const currentMonth = today.slice(0, 7);
  const prior = Array.from({length: 3}, (_, index) => {
    const date = new Date(Date.UTC(year, month - 2 - index, 1));
    const key = date.toISOString().slice(0, 7);
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    return {key, end: `${key}-${String(Math.min(day, lastDay)).padStart(2, '0')}`};
  });
  const expenses = transactions.filter(t => t.userId === userId && t.type === 'EXPENSE' && t.date <= today);
  const covered = prior.filter(p => expenses.some(t => t.date.startsWith(p.key)));
  if (covered.length < 2) return [];
  const names = new Map(categories.filter(c => c.userId === userId && c.kind === 'EXPENSE').map(c => [c.id, c.name]));
  const current = new Map<string, {amount: number; ids: string[]}>();
  const previous = new Map<string, number>();
  for (const tx of expenses) {
    const isCurrent = tx.date.startsWith(currentMonth);
    const isPrior = covered.some(p => tx.date.startsWith(p.key) && tx.date <= p.end);
    if (!isCurrent && !isPrior) continue;
    const parts = tx.splits?.length ? tx.splits : [{categoryId: tx.categoryId ?? '', amountPaise: tx.amountPaise}];
    for (const part of parts) {
      if (!names.has(part.categoryId) || part.amountPaise <= 0) continue;
      if (isCurrent) {
        const item = current.get(part.categoryId) ?? {amount: 0, ids: []};
        item.amount += part.amountPaise;
        if (!item.ids.includes(tx.id)) item.ids.push(tx.id);
        current.set(part.categoryId, item);
      } else previous.set(part.categoryId, (previous.get(part.categoryId) ?? 0) + part.amountPaise);
    }
  }
  const result: SpendingChange[] = [];
  for (const [categoryId, categoryName] of names) {
    const item = current.get(categoryId);
    const currentPaise = item?.amount ?? 0;
    const averagePaise = Math.round((previous.get(categoryId) ?? 0) / covered.length);
    const difference = currentPaise - averagePaise;
    const changePct = averagePaise ? difference / averagePaise * 100 : null;
    if (Math.abs(difference) < 50000 || (changePct !== null && Math.abs(changePct) < 25)) continue;
    result.push({categoryId, categoryName, currentPaise, averagePaise, changePct,
      comparisonMonths: covered.length, transactionIds: item?.ids ?? []});
  }
  return result.sort((a,b) => Math.abs(b.currentPaise-b.averagePaise) - Math.abs(a.currentPaise-a.averagePaise)).slice(0, 5);
}
