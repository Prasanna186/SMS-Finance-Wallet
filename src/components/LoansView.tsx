import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calculator, Plus, RefreshCw } from 'lucide-react';
import { estimateLoanSchedule, estimatedPayoffDate, suggestedEmi, validateLoanDetails, type LoanDetails } from '../../shared/loans.ts';
import type { LoanRecord } from '../../shared/types.ts';
import { walletDate } from '../../shared/financeEngine.ts';
import { api } from '../lib/api.ts';
import { formatInrFromPaise, formatShortDate } from '../lib/format.ts';

type Form = { name: string; principal: string; outstanding: string; rate: string; emi: string; tenure: string; due: string };
const emptyForm = (): Form => ({ name: '', principal: '', outstanding: '', rate: '', emi: '', tenure: '36', due: walletDate() });
const rupees = (paise: number) => String(paise / 100);
const paise = (value: string) => value.trim() ? Math.round(Number(value) * 100) : NaN;

export function LoansView({ hidden, dateFormat, loanRevision = 0, onLoansChanged }: { hidden: boolean; dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD'; loanRevision?: number; onLoansChanged?: () => void }) {
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [paymentId, setPaymentId] = useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(walletDate());
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [undoId, setUndoId] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try { setLoans(await api.getLoans()); setError(''); }
    catch (e) {
      setError(e instanceof Error && /permission|denied/i.test(e.message)
        ? 'Loan access is unavailable. Deploy the updated Firestore rules to enable loan tracking.'
        : e instanceof Error ? e.message : 'Unable to load loans.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load, loanRevision]);
  const money = (n: number) => formatInrFromPaise(n, hidden);
  const change = (key: keyof Form, value: string) => setForm(f => f ? { ...f, [key]: value } : f);
  const details = (): LoanDetails => {
    if (!form) throw new Error('Enter loan details.');
    return validateLoanDetails({ name: form.name, principalPaise: paise(form.principal),
      outstandingPaise: paise(form.outstanding || form.principal), annualRatePct: form.rate.trim() ? Number(form.rate) : NaN,
      emiPaise: paise(form.emi), tenureMonths: Number(form.tenure), nextDueDate: form.due });
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const input = details();
      const saved = editId ? await api.changeLoan(editId, 'edit', input) : await api.createLoan(input);
      setLoans(list => editId ? list.map(l => l.id === saved.id ? saved : l) : [...list, saved]);
      onLoansChanged?.();
      setForm(null); setEditId(null); setNotice('Loan saved.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to save loan.'); }
    finally { setBusy(false); }
  };
  const edit = (loan: LoanRecord) => {
    setEditId(loan.id); setForm({ name: loan.name, principal: rupees(loan.principalPaise),
      outstanding: rupees(loan.outstandingPaise), rate: String(loan.annualRatePct), emi: rupees(loan.emiPaise),
      tenure: String(loan.tenureMonths), due: loan.nextDueDate });
    setError(''); setNotice('');
  };
  const update = async (id: string, action: 'pay' | 'undo') => {
    setBusy(true); setError(''); setNotice('');
    try {
      const updated = await api.changeLoan(id, action, action === 'pay' ? { amountPaise: paise(paymentAmount), date: paymentDate } : undefined);
      setLoans(list => list.map(l => l.id === id ? updated : l));
      onLoansChanged?.();
      setPaymentId(null); setUndoId(null); setNotice(action === 'pay' ? 'Installment recorded.' : 'Last installment undone.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to update loan.'); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    setBusy(true); setError('');
    try { await api.deleteLoan(id); setLoans(list => list.filter(l => l.id !== id)); onLoansChanged?.(); setDeleteId(null); setNotice('Loan removed.'); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to remove loan.'); }
    finally { setBusy(false); }
  };
  const summaries = useMemo(() => loans.map(loan => ({ loan,
    schedule: estimateLoanSchedule(loan.outstandingPaise, loan.annualRatePct, loan.emiPaise) })), [loans]);
  const fields: Array<[keyof Form, string, string]> = [
    ['name', 'Loan name', 'text'], ['principal', 'Original principal (₹)', 'number'],
    ['outstanding', 'Outstanding balance (₹)', 'number'], ['rate', 'Annual interest (%)', 'number'],
    ['emi', 'Monthly EMI (₹)', 'number'], ['tenure', 'Original tenure (months)', 'number'], ['due', 'Next due date', 'date'],
  ];
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="font-display text-xl font-semibold">Loans &amp; EMI Tracking</h1>
        <p className="text-sm text-[var(--fw-text-muted)]">Track outstanding balances and estimated payoff dates.</p></div>
      <div className="flex gap-2">
        <button type="button" disabled={loading || busy} onClick={() => void load()} aria-label="Refresh loans" className="fw-btn-secondary p-2"><RefreshCw size={16} /></button>
        <button type="button" disabled={busy} onClick={() => { setEditId(null); setForm(emptyForm()); setError(''); }} className="fw-btn-primary inline-flex items-center gap-2 px-3 py-2 text-sm"><Plus size={16} /> Add loan</button>
      </div>
    </div>
    {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-600 dark:text-emerald-400">{notice}</p>}
    {form && <form onSubmit={save} className="fw-card space-y-3 p-4">
      <h2 className="font-semibold">{editId ? 'Edit loan' : 'Add loan'}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(([key, label, type]) => <label key={key} className="space-y-1 text-xs">
          <span>{label}</span>
          <input className="fw-input w-full px-3 py-2 text-sm" type={type} value={form[key]}
            required={key !== 'outstanding'} min={type === 'number' ? (key === 'rate' || key === 'outstanding' ? 0 : 0.01) : undefined}
            max={key === 'rate' ? 100 : key === 'tenure' ? 600 : undefined}
            step={type === 'number' ? (key === 'tenure' ? 1 : '0.01') : undefined}
            placeholder={key === 'outstanding' ? 'Defaults to principal' : undefined}
            onChange={e => change(key, e.target.value)} />
        </label>)}
      </div>
      <button type="button" onClick={() => {
        const emi = suggestedEmi(paise(form.principal), Number(form.rate), Number(form.tenure));
        if (!emi || !form.rate.trim()) { setError('Enter principal, rate and tenure first.'); return; }
        change('emi', rupees(emi)); setError('');
      }} className="fw-btn-secondary inline-flex items-center gap-2 px-3 py-2 text-xs"><Calculator size={15} /> Estimate EMI</button>
      <p className="text-xs text-[var(--fw-text-muted)]">EMI estimates assume a fixed annual rate and monthly reducing balance.</p>
      <div className="flex gap-2"><button disabled={busy} className="fw-btn-primary px-4 py-2 text-sm">Save loan</button>
        <button type="button" onClick={() => { setForm(null); setEditId(null); }} className="fw-btn-secondary px-4 py-2 text-sm">Cancel</button></div>
    </form>}
    {loading && <p className="text-sm">Loading loans…</p>}
    {!loading && !loans.length && !error && !form && <div className="fw-card p-5 text-sm">No loans tracked yet. Add a loan to see its repayment schedule.</div>}
    {summaries.map(({ loan, schedule }) => {
      const progress = Math.max(0, Math.min(100, (loan.principalPaise - loan.outstandingPaise) / loan.principalPaise * 100));
      const payoffDate = estimatedPayoffDate(loan.nextDueDate, schedule.monthsRemaining);
      return <section key={loan.id} className="fw-card space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap justify-between gap-2"><div><h2 className="font-semibold">{loan.name}</h2>
          <p className="text-xs text-[var(--fw-text-muted)]">{loan.annualRatePct}% annual · {loan.outstandingPaise ? 'Next due ' + formatShortDate(loan.nextDueDate, dateFormat) : 'Paid off'}</p></div>
          <strong className="font-mono-num">{money(loan.outstandingPaise)} outstanding</strong></div>
        <div><div className="mb-1 flex justify-between text-xs"><span>Principal repaid</span><span>{Math.round(progress)}%</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-400/20"><div className="h-full rounded-full bg-emerald-500" style={{ width: progress + '%' }} /></div></div>
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div><p className="text-xs text-[var(--fw-text-muted)]">Months remaining</p><strong>{schedule.monthsRemaining ?? 'Unknown'}</strong></div>
          <div><p className="text-xs text-[var(--fw-text-muted)]">Monthly EMI</p><strong>{money(loan.emiPaise)}</strong></div>
          <div><p className="text-xs text-[var(--fw-text-muted)]">Estimated interest left</p><strong>{schedule.interestTotalPaise === null ? 'Unknown' : money(schedule.interestTotalPaise)}</strong></div>
        </div>
        {schedule.warning && <p className="text-xs text-amber-600 dark:text-amber-400">{schedule.warning}</p>}
        {payoffDate && <p className="text-xs text-[var(--fw-text-muted)]">Estimated final installment · {formatShortDate(payoffDate, dateFormat)}</p>}
        <div className="flex flex-wrap gap-2 text-xs">
          {!!loan.outstandingPaise && <button type="button" disabled={busy} onClick={() => {
            const interest = Math.round(loan.outstandingPaise * loan.annualRatePct / 1200);
            setPaymentId(loan.id); setPaymentAmount(rupees(Math.min(loan.emiPaise, loan.outstandingPaise + interest)));
            setPaymentDate(walletDate()); setError('');
          }} className="fw-btn-primary px-3 py-2">Record installment</button>}
          <button type="button" disabled={busy} onClick={() => edit(loan)} className="fw-btn-secondary px-3 py-2">Edit</button>
          <button type="button" disabled={busy} onClick={() => setDeleteId(loan.id)} className="fw-btn-secondary px-3 py-2">Remove</button>
        </div>
        {paymentId === loan.id && <form className="space-y-2 rounded-lg border border-slate-400/30 p-3 text-xs" onSubmit={e => { e.preventDefault(); void update(loan.id, 'pay'); }}>
          <p>Updates loan tracking only. Log the wallet transaction separately if needed.</p>
          <label className="block">Payment (₹)<input required type="number" min="0.01" step="0.01" className="fw-input mt-1 w-full p-2" value={paymentAmount} onChange={e => setPaymentAmount(e.target.value)} /></label>
          <label className="block">Payment date<input required type="date" max={walletDate()} className="fw-input mt-1 w-full p-2" value={paymentDate} onChange={e => setPaymentDate(e.target.value)} /></label>
          <div className="flex gap-2"><button disabled={busy} className="fw-btn-primary px-3 py-2">Confirm installment</button>
            <button type="button" onClick={() => setPaymentId(null)} className="fw-btn-secondary px-3 py-2">Cancel</button></div>
        </form>}
        {deleteId === loan.id && <div className="flex flex-wrap items-center gap-2 text-xs"><span>Remove this loan and its history?</span>
          <button disabled={busy} onClick={() => void remove(loan.id)} className="rounded bg-red-600 px-3 py-2 text-white">Confirm remove</button>
          <button onClick={() => setDeleteId(null)}>Cancel</button></div>}
        <details className="text-xs"><summary className="cursor-pointer font-medium">Payment history ({loan.payments.length})</summary>
          {loan.payments.length ? [...loan.payments].reverse().map((p, i) => <div key={p.id} className="border-t border-slate-400/20 py-2">
            <p>{formatShortDate(p.date, dateFormat)} · {money(p.amountPaise)}</p>
            <p className="text-[var(--fw-text-muted)]">Principal {money(p.principalPaise)} · Interest {money(p.interestPaise)}</p>
            {i === 0 && <button disabled={busy} onClick={() => setUndoId(loan.id)} className="mt-1 text-blue-600 dark:text-blue-400">Undo last installment</button>}
          </div>) : <p className="py-2">No installments recorded.</p>}
          {undoId === loan.id && <div className="flex gap-2"><button disabled={busy} onClick={() => void update(loan.id, 'undo')} className="fw-btn-secondary px-2 py-1">Confirm undo</button><button onClick={() => setUndoId(null)}>Cancel</button></div>}
        </details>
        <details className="text-xs"><summary className="cursor-pointer font-medium">Estimated repayment schedule</summary>
          <div className="mt-2 max-h-64 overflow-auto"><table className="w-full text-left"><thead><tr><th>Month</th><th>Principal</th><th>Interest</th><th>Balance</th></tr></thead>
            <tbody>{schedule.rows.map(r => <tr key={r.month} className="border-t border-slate-400/20"><td>{r.month}</td><td>{money(r.principalPaise)}</td><td>{money(r.interestPaise)}</td><td>{money(r.balancePaise)}</td></tr>)}</tbody></table></div>
        </details>
      </section>;
    })}
    <p className="text-xs text-[var(--fw-text-muted)]">Estimates assume fixed monthly interest. Actual lender schedules and fees may differ.</p>
  </div>;
}
