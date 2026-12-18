import { useState } from 'react';
import type { AccountRecord, TransactionRecord } from '../../shared/types';
import { parseStatementBalance, reconciliationDifference } from '../../shared/reconciliation';
import { formatInrFromPaise, formatShortDate } from '../lib/format';
import { api } from '../lib/api';
import { transactionTone } from '../lib/transactionTone';
import { StatementReview } from './StatementReview';

export function ReconciliationPanel({ account, transactions, hidden, onCancel, onPosted, onImported }: {
  account: AccountRecord; transactions: TransactionRecord[]; hidden: boolean; onCancel: () => void; onPosted: () => void; onImported: () => void;
}) {
  const [input, setInput] = useState('');
  const [cardKind, setCardKind] = useState<'owed' | 'credit'>('owed');
  const [reviewedBalance, setReviewedBalance] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const current = account.currentBalancePaise ?? account.openingBalancePaise;
  const parsed = parseStatementBalance(input);
  const target = account.type === 'CREDIT_CARD' && parsed !== null
    ? parsed < 0 ? null : cardKind === 'owed' ? -parsed : parsed
    : parsed;
  const difference = target === null ? null : reconciliationDifference(current, target);
  const money = (n: number, plus = false) => formatInrFromPaise(n, hidden, plus);
  function review() {
    if (difference === null) { setError('Enter a valid balance with up to two decimal places.'); return; }
    setError('');
    setReviewedBalance(current);
  }
  async function post() {
    if (target === null || difference === null || reviewedBalance !== current) return;
    setBusy(true);
    setError('');
    try {
      await api.reconcileAccount(account.id, target / 100);
      onPosted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post the adjustment.');
    } finally { setBusy(false); }
  }
  return <div className="mt-4 space-y-3 border-t border-[var(--fw-border)] pt-3">
    <StatementReview account={account} transactions={transactions} hidden={hidden} onImported={onImported} />
    {account.type === 'CREDIT_CARD' && <label className="block text-sm font-medium">Card balance type
      <select className="fw-input mt-1 block min-h-11 w-full px-3" value={cardKind} disabled={busy}
        onChange={e => { setCardKind(e.target.value as typeof cardKind); setReviewedBalance(null); }}>
        <option value="owed">Amount owed</option><option value="credit">Credit balance</option>
      </select>
    </label>}
    <label className="block text-sm font-medium">Statement balance (₹)
      <input className="fw-input mt-1 block min-h-11 w-full px-3" inputMode={account.type === 'CREDIT_CARD' ? 'decimal' : 'text'} type="text"
        value={input} disabled={busy} onChange={e => { setInput(e.target.value); setReviewedBalance(null); setError(''); }} />
    </label>
    {reviewedBalance !== null && difference !== null && <div className="space-y-1 rounded-xl bg-[var(--fw-surface-subtle)] p-3 text-sm">
      <div className="flex justify-between gap-2"><span>Wallet balance</span><strong>{money(current)}</strong></div>
      <div className="flex justify-between gap-2"><span>Statement balance</span><strong>{money(target!)}</strong></div>
      <div className="flex justify-between gap-2"><span>Adjustment</span><strong>{money(difference, true)}</strong></div>
      {reviewedBalance !== current && <p role="alert">The wallet balance changed. Review the updated difference before posting.</p>}
      {difference === 0 && <p>Balances already match. No adjustment is needed.</p>}
    </div>}
    {error && <p role="alert" className="text-sm text-[var(--fw-expense)]">{error}</p>}
    <div className="flex flex-wrap gap-2">
      {reviewedBalance === null || reviewedBalance !== current
        ? <button type="button" className="fw-btn-primary min-h-11 px-4 text-sm" onClick={review}>Review difference</button>
        : difference === 0
          ? <button type="button" className="fw-btn-primary min-h-11 px-4 text-sm" onClick={onCancel}>Done</button>
          : <button type="button" disabled={busy} className="fw-btn-primary min-h-11 px-4 text-sm disabled:opacity-50" onClick={() => void post()}>{busy ? 'Posting…' : 'Post adjustment'}</button>}
      <button type="button" disabled={busy} className="fw-btn-secondary min-h-11 px-4 text-sm" onClick={onCancel}>Cancel</button>
    </div>
  </div>;
}

export function ReconciliationHistory({ accountId, transactions, hidden, dateFormat }: {
  accountId: string; transactions: TransactionRecord[]; hidden: boolean; dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
}) {
  const entries = transactions.filter(t => t.accountId === accountId && t.source === 'RECONCILIATION' && t.type === 'ADJUSTMENT')
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  if (!entries.length) return null;
  return <details className="mt-3 border-t border-[var(--fw-border)] pt-2 text-sm">
    <summary className="cursor-pointer py-2 font-medium text-[var(--fw-secondary)]">Adjustment history ({entries.length})</summary>
    {entries.map(tx => <div key={tx.id} className="flex justify-between gap-3 border-t border-[var(--fw-border)] py-2">
      <span>{formatShortDate(tx.date, dateFormat)}</span>
      <strong className={transactionTone(tx)}>{formatInrFromPaise(tx.amountPaise, hidden, true)}</strong>
    </div>)}
  </details>;
}
