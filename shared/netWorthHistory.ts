import type { AccountRecord, TransactionRecord } from './types.ts';

export interface NetWorthPoint {
  month: string;
  asOf: string;
  assetsPaise: number;
  cardDebtPaise: number;
  netWorthPaise: number;
}

function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(date + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

/** Signed account changes follow the wallet ledger's transaction rules. */
function changes(tx: TransactionRecord): Array<[string, number]> {
  if (tx.type === 'INCOME' || tx.type === 'REFUND' || tx.type === 'ADJUSTMENT') return [[tx.accountId, tx.amountPaise]];
  if (tx.type === 'EXPENSE') return [[tx.accountId, -tx.amountPaise]];
  if ((tx.type === 'TRANSFER' || tx.type === 'CREDIT_CARD_PAYMENT') && tx.toAccountId) {
    return [[tx.accountId, -tx.amountPaise], [tx.toAccountId, tx.amountPaise]];
  }
  return [];
}

export function netWorthHistory(
  accounts: AccountRecord[], transactions: TransactionRecord[], today: string, months: number
): NetWorthPoint[] {
  if (!validDate(today) || !Number.isInteger(months) || months < 1 || months > 120) {
    throw new Error('Invalid net worth history range.');
  }
  const included = accounts.filter(a => !a.archived && a.includeInTotals);
  if (!included.length) return [];
  const byId = new Map(included.map(a => [a.id, a]));
  const entries: Array<{ date: string; accountId: string; delta: number }> = [];
  const firstActivity = new Map<string, string>();
  for (const tx of transactions) {
    if (!validDate(tx.date) || tx.date > today) continue;
    for (const [id, delta] of changes(tx)) {
      if (!byId.has(id) || !Number.isFinite(delta)) continue;
      entries.push({ date: tx.date, accountId: id, delta });
      if (!firstActivity.has(id) || tx.date < firstActivity.get(id)!) firstActivity.set(id, tx.date);
    }
  }
  for (const a of included) {
    const created = a.createdAt?.slice(0, 10);
    const opened = validDate(created) ? created : today;
    const activity = firstActivity.get(a.id);
    const effective = activity && activity < opened ? activity : opened;
    entries.push({ date: effective, accountId: a.id, delta: a.openingBalancePaise });
  }
  entries.sort((a, b) => a.date.localeCompare(b.date));
  const earliest = entries[0].date.slice(0, 7);
  const [year, month] = today.split('-').map(Number);
  const cutoffs: Array<{ month: string; asOf: string }> = [];
  for (let offset = months - 1; offset >= 0; offset--) {
    const first = new Date(Date.UTC(year, month - 1 - offset, 1));
    const key = first.toISOString().slice(0, 7);
    if (key < earliest) continue;
    const end = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    cutoffs.push({ month: key, asOf: end < today ? end : today });
  }
  const balances = new Map<string, number>();
  let index = 0;
  return cutoffs.map(point => {
    while (index < entries.length && entries[index].date <= point.asOf) {
      const entry = entries[index++];
      balances.set(entry.accountId, (balances.get(entry.accountId) ?? 0) + entry.delta);
    }
    let assetsPaise = 0;
    let cardDebtPaise = 0;
    for (const a of included) {
      const balance = balances.get(a.id) ?? 0;
      if (a.type === 'CREDIT_CARD') cardDebtPaise += Math.max(0, -balance);
      else assetsPaise += balance;
    }
    return { ...point, assetsPaise, cardDebtPaise, netWorthPaise: assetsPaise - cardDebtPaise };
  });
}
