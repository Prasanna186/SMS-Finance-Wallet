import { useState } from 'react';
import { parseStatementBalance } from '../../shared/reconciliation';
import { sharedBalance, validSharedExpense, type SharedExpense, type WalletExtras } from '../../shared/walletExtras';
import { walletDate } from '../../shared/financeEngine';
import { updateWalletExtras } from '../lib/walletExtras';
import { formatInrFromPaise } from '../lib/format';

export function SharedExpensesView({ uid, extras, ready, error, hidden }: {
  uid: string; extras: WalletExtras; ready?: boolean; error?: string; hidden: boolean;
}) {
  const [person, setPerson] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(walletDate());
  const [total, setTotal] = useState('');
  const [share, setShare] = useState('');
  const [paidBy, setPaidBy] = useState<'you'|'person'>('you');
  const [editing, setEditing] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const money = (v: number) => formatInrFromPaise(Math.abs(v), hidden);
  async function change(fn: (current: WalletExtras) => WalletExtras) {
    setBusy(true); setMessage('');
    try { await updateWalletExtras(uid, fn); return true; }
    catch (e) { setMessage(e instanceof Error ? e.message : 'Could not save shared expenses.'); return false; }
    finally { setBusy(false); }
  }
  function reset() { setEditing(null); setPerson(''); setDescription(''); setTotal(''); setShare(''); setDate(walletDate()); setPaidBy('you'); }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const item: SharedExpense = { id: editing ?? crypto.randomUUID(), person: person.trim(), description: description.trim(),
      date, totalPaise: parseStatementBalance(total) ?? 0, yourSharePaise: parseStatementBalance(share) ?? -1, paidBy,
      settled: editing ? extras.sharedExpenses.find(x => x.id === editing)?.settled ?? false : false };
    if (!validSharedExpense(item)) { setMessage('Enter a name, description, valid date and a share between zero and the total.'); return; }
    const ok = await change(current => {
      if (!editing && current.sharedExpenses.length >= 200) throw new Error('Shared expense limit reached.');
      if (editing && !current.sharedExpenses.some(x => x.id === editing)) throw new Error('This expense was removed on another device.');
      return { ...current, sharedExpenses: editing ? current.sharedExpenses.map(x => x.id === editing ? { ...item, settled: x.settled } : x) : [item, ...current.sharedExpenses] };
    });
    if (ok) { reset(); setMessage('Shared expense saved.'); }
  }
  function edit(item: SharedExpense) {
    setEditing(item.id); setPerson(item.person); setDescription(item.description); setDate(item.date);
    setTotal(String(item.totalPaise / 100)); setShare(String(item.yourSharePaise / 100)); setPaidBy(item.paidBy); setMessage('');
  }
  const balance = extras.sharedExpenses.reduce((sum, item) => sum + sharedBalance(item), 0);
  return <section className="space-y-4">
    <div className="fw-card space-y-2 p-4">
      <h2 className="text-lg font-semibold">Shared expenses</h2>
      <p className="text-sm opacity-75">Track a split with one other person and record settlements. These entries do not change account balances.</p>
      <p className="font-semibold">{balance > 0 ? 'Net owed to you' : balance < 0 ? 'Net you owe' : 'Net balance'} · {money(balance)}</p>
    </div>
    {error && <p role="alert">{error}</p>}
    <form onSubmit={save} className="fw-card grid gap-3 p-4 sm:grid-cols-2">
      <h3 className="font-semibold sm:col-span-2">{editing ? 'Edit shared expense' : 'Add shared expense'}</h3>
      {([['Person', person, setPerson, 'text'], ['Description', description, setDescription, 'text'],
        ['Date', date, setDate, 'date'], ['Total (INR)', total, setTotal, 'number'], ['Your share (INR)', share, setShare, 'number']] as const).map(([label, value, setter, type]) =>
        <label key={label} className="text-sm">{label}<input className="fw-input mt-1 block min-h-11 w-full px-3" required type={type}
          step={type === 'number' ? '0.01' : undefined} min={type === 'number' ? '0' : undefined}
          maxLength={type === 'text' ? label === 'Person' ? 80 : 120 : undefined} value={value} onChange={e => setter(e.target.value)} /></label>)}
      <label className="text-sm">Paid by<select className="fw-input mt-1 block min-h-11 w-full px-3" value={paidBy}
        onChange={e => setPaidBy(e.target.value as typeof paidBy)}><option value="you">You</option><option value="person">Other person</option></select></label>
      <div className="flex gap-2 sm:col-span-2">
        <button className="fw-btn-primary min-h-11 px-4" disabled={busy || !ready}>Save expense</button>
        {editing && <button type="button" className="fw-btn-secondary px-4" onClick={reset}>Cancel</button>}
      </div>
    </form>
    {message && <p role="status">{message}</p>}
    {extras.sharedExpenses.map(item => <article key={item.id} className="fw-card space-y-2 p-4">
      <h3 className="font-semibold">{item.description} · {item.person}</h3>
      <p className="text-sm">{item.date} · {item.settled ? 'Settled' : item.paidBy === 'you' ? 'Owed to you' : 'You owe'} · {money(item.paidBy === 'you' ? item.totalPaise - item.yourSharePaise : item.yourSharePaise)}</p>
      <div className="flex flex-wrap gap-2">
        <button className="fw-btn-secondary min-h-10 px-3" disabled={busy} onClick={() => edit(item)}>Edit</button>
        <button className="fw-btn-secondary min-h-10 px-3" disabled={busy} onClick={() => void change(c => ({ ...c,
          sharedExpenses: c.sharedExpenses.map(x => x.id === item.id ? { ...x, settled: !x.settled } : x) }))}>{item.settled ? 'Reopen' : 'Mark settled'}</button>
        <button className="fw-btn-secondary min-h-10 px-3" disabled={busy} onClick={() => setRemoveId(item.id)}>Remove</button>
        {removeId === item.id && <><button className="fw-btn-secondary px-3 text-red-600" disabled={busy} onClick={async () => {
          if (await change(c => ({ ...c, sharedExpenses: c.sharedExpenses.filter(x => x.id !== item.id) }))) {
            setRemoveId(null); if (editing === item.id) reset();
          }
        }}>Confirm removal</button><button className="px-3" onClick={() => setRemoveId(null)}>Cancel</button></>}
      </div>
    </article>)}
  </section>;
}
