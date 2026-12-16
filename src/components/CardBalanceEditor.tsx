import { useState } from 'react';
import { cardUtilization, parseCardBalanceInput } from '../../shared/cardUtilization';
import { formatInrFromPaise } from '../lib/format';

interface Props {
  balance: number;
  limit?: number;
  hidden: boolean;
  save: (balanceInr: number) => Promise<void>;
  cancel: () => void;
}

export function CardBalanceEditor({balance, limit, hidden, save, cancel}: Props) {
  const [kind, setKind] = useState<'outstanding' | 'credit'>(balance > 0 ? 'credit' : 'outstanding');
  const [amount, setAmount] = useState(hidden ? '' : String(Math.abs(balance) / 100));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const target = parseCardBalanceInput(amount, kind);
  const preview = target === null ? null : cardUtilization(target, limit);
  const money = (n: number) => formatInrFromPaise(n, hidden);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (target === null) { setError('Enter a non-negative amount with up to two decimal places.'); return; }
    setBusy(true);
    setError('');
    try { await save(target / 100); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to update the balance.'); }
    finally { setBusy(false); }
  }

  return <form onSubmit={submit} className="fw-card mt-4 space-y-3 p-4" aria-label="Update card balance">
    <h3 className="font-semibold">Update card balance</h3>
    <label className="block text-sm">Balance type
      <select className="fw-input mt-1 w-full p-2" value={kind} onChange={e=>setKind(e.target.value as typeof kind)}>
        <option value="outstanding">Outstanding amount</option>
        <option value="credit">Credit balance</option>
      </select>
    </label>
    <label className="block text-sm">Amount (₹)
      <input className="fw-input mt-1 w-full p-2" type="number" inputMode="decimal" min="0" step="0.01" required
        value={amount} onChange={e=>setAmount(e.target.value)}/>
    </label>
    {preview && <div className="rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800" aria-live="polite">
      <p>Outstanding · {money(preview.outstanding)}</p>
      <p>Available credit · {preview.available === null ? 'Not set' : money(preview.available)}</p>
      <p>Utilization · {hidden ? 'Hidden' : preview.percent === null ? 'Not set' : `${preview.percent.toFixed(1).replace(/\.0$/, '')}%`}</p>
    </div>}
    <p className="text-xs opacity-75">Saving records a balance adjustment in your ledger. It does not make a card payment.</p>
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="flex gap-2">
      <button className="fw-btn-primary min-h-10 px-4" disabled={busy} type="submit">{busy?'Saving…':'Save balance'}</button>
      <button className="fw-btn-secondary min-h-10 px-4" disabled={busy} type="button" onClick={cancel}>Cancel</button>
    </div>
  </form>;
}
