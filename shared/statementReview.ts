import type { CsvImportCandidate, TransactionRecord } from './types';

export type StatementMatch = { row: CsvImportCandidate; status: 'matched'|'possible'|'unmatched'; transactionId?: string };
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export function reviewStatement(rows: CsvImportCandidate[], transactions: TransactionRecord[], accountId: string): StatementMatch[] {
  const relevant = transactions.filter(t => t.accountId === accountId);
  const used = new Set<string>();
  return rows.map(row => {
    const candidates = relevant.filter(t => t.type === row.type && t.amountPaise === row.amountPaise &&
      t.date.slice(0, 10) === row.date.slice(0, 10));
    const exact = candidates.filter(t => {
      if (row.referenceNumber && t.referenceNumber)
        return normalize(t.referenceNumber) === normalize(row.referenceNumber);
      return !!normalize(row.merchant) && normalize(t.merchant) === normalize(row.merchant);
    });
    const available = exact.filter(t => !used.has(t.id));
    if (available.length === 1) {
      used.add(available[0].id);
      return { row, status: 'matched', transactionId: available[0].id };
    }
    return { row, status: candidates.length || row.isPotentialDuplicate ? 'possible' : 'unmatched' };
  });
}
