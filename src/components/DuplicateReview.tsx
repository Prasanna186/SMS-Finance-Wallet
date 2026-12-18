import React, { useMemo, useState } from 'react';
import { CopyCheck } from 'lucide-react';
import { findPossibleDuplicates } from '../../shared/duplicateReview.ts';
import type { AccountRecord, CategoryRecord, TransactionRecord } from '../../shared/types.ts';
import { formatInrFromPaise, formatShortDate } from '../lib/format.ts';
import { transactionTone } from '../lib/transactionTone';

export function DuplicateReview({ transactions, accounts, categories, hidden, dateFormat, busy, onEdit, onRecycle }: {
  transactions: TransactionRecord[]; accounts: AccountRecord[]; categories: CategoryRecord[];
  hidden: boolean; dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD'; busy: boolean;
  onEdit: (tx: TransactionRecord) => void; onRecycle: (id: string) => Promise<void>;
}) {
  const pairs = useMemo(() => findPossibleDuplicates(transactions), [transactions]);
  const [open, setOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [limit, setLimit] = useState(20);
  const recycle = async (id: string) => {
    if (busy) return;
    await onRecycle(id);
    setConfirmId(null);
  };
  return (
    <section className="fw-card p-4">
      <button type="button" aria-expanded={open} onClick={() => { setOpen(!open); setConfirmId(null); }}
        className="flex w-full items-center justify-between gap-3 text-left text-sm font-semibold">
        <span className="inline-flex items-center gap-2"><CopyCheck size={17} className="text-blue-500" /> Review possible duplicates</span>
        <span className="rounded-full bg-slate-400/15 px-2.5 py-1 text-xs">{pairs.length} pairs</span>
      </button>
      {open && <div className="mt-3 space-y-3 border-t border-slate-400/20 pt-3">
        <p className="text-xs text-[var(--fw-text-muted)]">Compare matching entries before moving one to the recycle bin. Nothing is removed automatically.</p>
        {!pairs.length && <p className="text-sm">No possible duplicate pairs found.</p>}
        {pairs.slice(0, limit).map(pair => <div key={pair.id} className="space-y-2 rounded-xl border border-slate-400/25 p-3">
          <p className="text-xs font-semibold text-[var(--fw-text-muted)]">
            {pair.reason === 'REFERENCE' ? 'Same reference · within 7 days' : 'Same merchant or description · within 1 day'}
          </p>
          {[pair.first, pair.second].map(tx => <div key={tx.id} className="space-y-2 rounded-lg bg-slate-400/10 p-3">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-medium">{tx.merchant || tx.description || tx.type}</span>
              <span className={`font-mono-num text-sm font-semibold ${transactionTone(tx)}`}>{formatInrFromPaise(tx.amountPaise, hidden)}</span>
            </div>
            <p className="text-xs text-[var(--fw-text-muted)]">
              {formatShortDate(tx.date, dateFormat)} · {tx.type} · {accounts.find(a => a.id === tx.accountId)?.name ?? 'Account'}
              {tx.categoryId && ' · ' + (categories.find(c => c.id === tx.categoryId)?.name ?? 'Category')}
            </p>
            {tx.description && tx.description !== tx.merchant && <p className="text-xs">{tx.description}</p>}
            <div className="flex flex-wrap gap-3 text-xs">
              <button type="button" disabled={busy} onClick={() => onEdit(tx)} className="text-blue-600 dark:text-blue-400">Edit</button>
              <button type="button" disabled={busy} onClick={() => setConfirmId(tx.id)} className="text-red-600 dark:text-red-400">Move to recycle bin</button>
            </div>
            {confirmId === tx.id && <div className="flex flex-wrap items-center gap-2 border-t border-slate-400/20 pt-2 text-xs">
              <span>Move this entry to the recycle bin?</span>
              <button type="button" disabled={busy} onClick={() => void recycle(tx.id)} className="rounded-md bg-red-600 px-2 py-1.5 text-white">Confirm</button>
              <button type="button" disabled={busy} onClick={() => setConfirmId(null)} className="rounded-md border px-2 py-1.5">Cancel</button>
            </div>}
          </div>)}
        </div>)}
        {limit < pairs.length && <button type="button" onClick={() => setLimit(limit + 20)} className="fw-btn-secondary px-3 py-2 text-xs">Show more</button>}
      </div>}
    </section>
  );
}
