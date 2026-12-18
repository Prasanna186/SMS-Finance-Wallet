import { useState } from 'react';
import type { AccountRecord, TransactionRecord } from '../../shared/types';
import { reviewStatement, type StatementMatch } from '../../shared/statementReview';
import { api } from '../lib/api';
import { formatInrFromPaise } from '../lib/format';
import { transactionTone } from '../lib/transactionTone';

export function StatementReview({ account, transactions, hidden, onImported }: {
  account: AccountRecord; transactions: TransactionRecord[]; hidden: boolean; onImported: () => void;
}) {
  const [csv, setCsv] = useState('');
  const [name, setName] = useState('statement.csv');
  const [rows, setRows] = useState<StatementMatch[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const matchedIds = new Set(rows.flatMap(r => r.transactionId ? [r.transactionId] : []));
  const dates = rows.map(r => r.row.date).sort();
  const walletOnly = dates.length ? transactions.filter(t => t.accountId === account.id &&
    (t.type === 'INCOME' || t.type === 'EXPENSE') && t.date >= dates[0] && t.date <= dates[dates.length - 1] && !matchedIds.has(t.id)) : [];
  async function parse() {
    setBusy(true); setMessage(''); setRows([]); setSelected(new Set());
    try {
      const result = await api.parseCsv(csv, account.id);
      const review = reviewStatement(result.rows, transactions, account.id);
      setRows(review);
      setSelected(new Set(review.flatMap((r, i) => r.status === 'unmatched' ? [i] : [])));
      if (!review.length) setMessage('No valid INR statement rows found.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not read the statement.'); }
    finally { setBusy(false); }
  }
  async function commit() {
    const chosen = rows.filter((r, i) => selected.has(i) && r.status !== 'matched');
    if (!chosen.length) return;
    setBusy(true); setMessage('');
    try {
      const result = await api.commitImport({ source: 'CSV', fileName: name, records: chosen.map(({ row, status }) => ({
        accountId: account.id, type: row.type, amountPaise: row.amountPaise, date: row.date,
        merchant: row.merchant, description: row.description, categoryId: row.suggestedCategoryId,
        referenceNumber: row.referenceNumber, forceImport: status === 'possible',
      })) });
      setMessage(`Imported ${result.importedCount} rows. ${result.duplicatesSkipped} duplicates skipped.`);
      setRows([]); setSelected(new Set()); setCsv(''); onImported();
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not import selected rows.'); }
    finally { setBusy(false); }
  }
  return <details className="border-t border-[var(--fw-border)] pt-3">
    <summary className="cursor-pointer text-sm font-medium">Compare a CSV statement</summary>
    <div className="mt-3 space-y-3">
      <p className="text-xs opacity-75">Compare INR rows with this account. Review possible matches before importing missing entries.</p>
      <input type="file" accept=".csv,text/csv" disabled={busy} onChange={async e => {
        const file = e.target.files?.[0]; if (!file) return;
        if (file.size > 2 * 1024 * 1024) { setMessage('Choose a CSV under 2 MB.'); return; }
        try { setCsv(await file.text()); setName(file.name); setRows([]); setSelected(new Set()); }
        catch { setMessage('Could not read the file.'); }
      }} />
      <label className="block text-xs">Or paste CSV<textarea className="fw-input mt-1 block min-h-24 w-full px-3 py-2"
        value={csv} disabled={busy} onChange={e => { setCsv(e.target.value); setRows([]); setSelected(new Set()); }} /></label>
      <button className="fw-btn-secondary min-h-11 px-3" disabled={busy || !csv.trim()} onClick={() => void parse()}>Compare rows</button>
      {rows.length > 0 && <>
        <p className="text-sm">{rows.filter(r => r.status === 'matched').length} matched · {rows.filter(r => r.status === 'possible').length} possible · {rows.filter(r => r.status === 'unmatched').length} missing</p>
        {walletOnly.length > 0 && <details className="text-xs">
          <summary className="cursor-pointer">{walletOnly.length} wallet entries without a confirmed match</summary>
          {walletOnly.map(t => <p key={t.id} className="py-1">{t.date} · {t.merchant} · <span className={transactionTone(t, account.id)}>{formatInrFromPaise(t.amountPaise, hidden)}</span></p>)}
        </details>}
        <div className="max-h-72 space-y-2 overflow-auto">
          {rows.map(({ row, status }, i) => <label key={i} className="flex items-center gap-3 rounded-lg border border-[var(--fw-border)] p-2 text-xs">
            <input type="checkbox" checked={selected.has(i)} disabled={busy || status === 'matched'} onChange={e => {
              const next = new Set(selected); if (e.target.checked) next.add(i); else next.delete(i); setSelected(next);
            }} />
            <span>{row.date} · {row.merchant} · <span className={row.type === 'INCOME' ? 'fw-text-income' : 'fw-text-expense'}>{formatInrFromPaise(row.amountPaise, hidden)}</span> · {status}</span>
          </label>)}
        </div>
        <button className="fw-btn-primary min-h-11 px-3" disabled={busy || !selected.size} onClick={() => void commit()}>Import selected rows</button>
      </>}
      {message && <p role="status" className="text-sm">{message}</p>}
    </div>
  </details>;
}
