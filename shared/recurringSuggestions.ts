import { nextRecurringDate } from './recurring';
import type { RecurrenceFrequency, RecurringPaymentRecord, TransactionRecord } from './types';

export interface RecurringSuggestion {
  key: string;
  merchant: string;
  accountId: string;
  categoryId?: string;
  amountPaise: number;
  frequency: RecurrenceFrequency;
  nextDueDate: string;
  occurrences: number;
}

const normalize = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const dayNumber = (date: string) => Date.parse(date + 'T12:00:00Z') / 86400000;
function validDate(date: string) {
  const value = dayNumber(date);
  return Number.isFinite(value) && new Date(value * 86400000).toISOString().slice(0, 10) === date;
}

export function recurringSuggestions(transactions: TransactionRecord[], schedules: RecurringPaymentRecord[], today: string): RecurringSuggestion[] {
  if (!validDate(today)) return [];
  const groups = new Map<string, TransactionRecord[]>();
  for (const tx of transactions) {
    const merchant = normalize(tx.merchant || tx.description || '');
    if (tx.type !== 'EXPENSE' || tx.source === 'RECURRING' || tx.splits?.length || !merchant ||
        !tx.accountId || !Number.isSafeInteger(tx.amountPaise) || tx.amountPaise <= 0 ||
        !validDate(tx.date) || tx.date > today) continue;
    const key = JSON.stringify([merchant, tx.accountId, tx.categoryId ?? '']);
    const group = groups.get(key) ?? [];
    group.push(tx);
    groups.set(key, group);
  }
  const candidates: RecurringSuggestion[] = [];
  const frequencies: Array<[RecurrenceFrequency, number, number]> = [
    ['WEEKLY', 2, 10], ['MONTHLY', 5, 40], ['QUARTERLY', 10, 110],
  ];
  for (const [key, group] of groups) {
    group.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    const latest = group[0];
    if (schedules.some(s => s.accountId === latest.accountId &&
      [s.name, s.merchant].some(name => normalize(name) === normalize(latest.merchant || latest.description)))) continue;
    // Use one payment per date and compare the latest matching amounts.
    const dates = new Set<string>();
    const matching = group.filter(tx => {
      if (dates.has(tx.date) || Math.abs(tx.amountPaise - latest.amountPaise) > latest.amountPaise * 0.1) return false;
      dates.add(tx.date);
      return true;
    });
    if (matching.length < 3) continue;
    const recent = matching.slice(0, 3).reverse();
    for (const [frequency, tolerance, maxAge] of frequencies) {
      if (dayNumber(today) - dayNumber(latest.date) > maxAge) continue;
      if (!recent.slice(1).every((tx, i) => Math.abs(dayNumber(tx.date) - dayNumber(nextRecurringDate(recent[i].date, frequency))) <= tolerance)) continue;
      let nextDueDate = nextRecurringDate(latest.date, frequency);
      while (nextDueDate < today) nextDueDate = nextRecurringDate(nextDueDate, frequency);
      candidates.push({ key, merchant: latest.merchant || latest.description, accountId: latest.accountId,
        categoryId: latest.categoryId, amountPaise: latest.amountPaise, frequency, nextDueDate, occurrences: matching.length });
      break;
    }
  }
  return candidates.sort((a, b) => b.occurrences - a.occurrences || a.merchant.localeCompare(b.merchant)).slice(0, 10);
}
