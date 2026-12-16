import type { CategoryRecord, TransactionRecord } from './types';

export interface MerchantInsight {
  key: string;
  name: string;
  totalPaise: number;
  averagePaise: number;
  count: number;
  sharePct: number;
  latestDate: string;
  transactionIds: string[];
  topCategory?: string;
}

export function merchantInsights(transactions: TransactionRecord[], categories: CategoryRecord[],
  userId: string, start: string, end: string): MerchantInsight[] {
  const names = new Map(categories.filter(c => c.userId === userId && c.kind === 'EXPENSE').map(c => [c.id, c.name]));
  const groups = new Map<string, { name: string; total: number; ids: string[]; latest: string; categories: Map<string, number> }>();
  let total = 0;
  for (const tx of transactions) {
    if (tx.userId !== userId || tx.type !== 'EXPENSE' || tx.date < start || tx.date > end ||
      !Number.isSafeInteger(tx.amountPaise) || tx.amountPaise <= 0) continue;
    const name = tx.merchant.trim().replace(/\s+/g, ' ') || 'Unspecified merchant';
    const key = name.toLocaleLowerCase('en-IN');
    const group = groups.get(key) ?? { name, total: 0, ids: [], latest: '', categories: new Map<string, number>() };
    group.total += tx.amountPaise;
    group.ids.push(tx.id);
    if (tx.date > group.latest) group.latest = tx.date;
    const parts = tx.splits?.length ? tx.splits : [{ categoryId: tx.categoryId ?? '', amountPaise: tx.amountPaise }];
    for (const part of parts) {
      const category = names.get(part.categoryId);
      if (category && Number.isSafeInteger(part.amountPaise) && part.amountPaise > 0)
        group.categories.set(category, (group.categories.get(category) ?? 0) + part.amountPaise);
    }
    groups.set(key, group);
    total += tx.amountPaise;
  }
  return [...groups].map(([key, group]) => ({ key, name: group.name, totalPaise: group.total,
    averagePaise: Math.round(group.total / group.ids.length), count: group.ids.length,
    sharePct: total ? group.total / total * 100 : 0, latestDate: group.latest, transactionIds: group.ids,
    topCategory: [...group.categories].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0],
  })).sort((a, b) => b.totalPaise - a.totalPaise || a.name.localeCompare(b.name));
}
