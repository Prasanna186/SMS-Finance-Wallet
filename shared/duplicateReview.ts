import type { TransactionRecord } from './types.ts';

export interface PossibleDuplicate {
  id: string;
  first: TransactionRecord;
  second: TransactionRecord;
  reason: 'REFERENCE' | 'MERCHANT';
}

const DAY = 86_400_000;
const normalizedText = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const reference = (t: TransactionRecord) => (t.referenceNumber ?? '').trim().toLowerCase();
const merchant = (t: TransactionRecord) => normalizedText(t.merchant || '') || normalizedText(t.description || '');
function dayNumber(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const time = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === date ? time / DAY : NaN;
}

/** Finds review candidates only. Each transaction appears in at most one pair. */
export function findPossibleDuplicates(transactions: TransactionRecord[]): PossibleDuplicate[] {
  const eligible = transactions.filter(t =>
    ['INCOME', 'EXPENSE', 'REFUND'].includes(t.type) && t.amountPaise > 0 && Number.isFinite(dayNumber(t.date))
  ).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const used = new Set<string>();
  const pairs: PossibleDuplicate[] = [];
  for (const reason of ['REFERENCE', 'MERCHANT'] as const) {
    const buckets = new Map<string, TransactionRecord[]>();
    for (const t of eligible) {
      if (used.has(t.id)) continue;
      const match = reason === 'REFERENCE' ? reference(t) : merchant(t);
      if (!match || (reason === 'MERCHANT' && match.length < 3)) continue;
      const key = JSON.stringify([t.accountId, t.type, t.amountPaise, match]);
      const bucket = buckets.get(key) ?? [];
      bucket.push(t);
      buckets.set(key, bucket);
    }
    for (const bucket of buckets.values()) {
      let last: TransactionRecord | undefined;
      let lastWithoutReference: TransactionRecord | undefined;
      for (const t of bucket) {
        if (used.has(t.id)) continue;
        const candidate = reason === 'REFERENCE' || !reference(t) ? last : lastWithoutReference;
        const gap = candidate ? dayNumber(t.date) - dayNumber(candidate.date) : Infinity;
        if (candidate && !used.has(candidate.id) && gap <= (reason === 'REFERENCE' ? 7 : 1)) {
          used.add(candidate.id);
          used.add(t.id);
          pairs.push({ id: candidate.id + ':' + t.id, first: candidate, second: t, reason });
          last = undefined;
          lastWithoutReference = undefined;
        } else {
          last = t;
          if (!reference(t)) lastWithoutReference = t;
        }
      }
    }
  }
  return pairs.sort((a, b) => b.second.date.localeCompare(a.second.date) || a.id.localeCompare(b.id));
}
