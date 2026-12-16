import { useMemo, useState } from 'react';
import { Repeat } from 'lucide-react';
import { recurringSuggestions, type RecurringSuggestion } from '../../shared/recurringSuggestions';
import type { RecurringPaymentRecord, TransactionRecord } from '../../shared/types';
import { formatInrFromPaise, formatShortDate } from '../lib/format';

export function RecurringSuggestions({ transactions, schedules, today, hidden, dateFormat, onReview }: {
  transactions: TransactionRecord[]; schedules: RecurringPaymentRecord[]; today: string; hidden: boolean;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD'; onReview: (suggestion: RecurringSuggestion) => void;
}) {
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const suggestions = useMemo(() => recurringSuggestions(transactions, schedules, today), [transactions, schedules, today])
    .filter(item => !dismissed.has(item.key));
  if (!suggestions.length) return null;
  return <section className="fw-card space-y-3 p-4 sm:p-5" aria-label="Recurring payment suggestions">
    <h2 className="flex items-center gap-2 font-semibold"><Repeat size={18} className="text-[var(--fw-secondary)]" /> Suggested recurring payments</h2>
    <p className="text-xs text-[var(--fw-text-muted)]">Based on repeated expenses. Review the details before adding a schedule.</p>
    {suggestions.map(item => <div key={item.key} className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--fw-border)] pt-3">
      <div><strong className="text-sm">{item.merchant}</strong>
        <p className="text-xs text-[var(--fw-text-muted)]">{item.frequency.toLowerCase()} · {formatInrFromPaise(item.amountPaise, hidden)} · {item.occurrences} payments</p>
        <p className="text-xs text-[var(--fw-text-muted)]">Estimated next date · {formatShortDate(item.nextDueDate, dateFormat)}</p>
      </div>
      <div className="flex gap-2">
        <button type="button" className="fw-btn-secondary min-h-11 px-3 text-sm" onClick={() => setDismissed(prev => new Set([...prev, item.key]))}>Dismiss</button>
        <button type="button" className="fw-btn-primary min-h-11 px-3 text-sm" onClick={() => onReview(item)}>Review</button>
      </div>
    </div>)}
  </section>;
}
