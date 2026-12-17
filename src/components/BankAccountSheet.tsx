import { useEffect, useRef, useState } from 'react';
import { Banknote, Building2, Landmark, ShieldCheck, Wallet, X } from 'lucide-react';
import { api } from '../lib/api';
import { SwipeToSave } from './SwipeToSave';

const BANK_ICONS = { landmark: Landmark, building: Building2, wallet: Wallet, banknote: Banknote, shield: ShieldCheck };
type BankIcon = keyof typeof BANK_ICONS;
const COLORS = [
  { name: 'Blue', value: '#2563EB' }, { name: 'Teal', value: '#0F766E' },
  { name: 'Purple', value: '#7C3AED' }, { name: 'Rose', value: '#BE185D' },
  { name: 'Green', value: '#15803D' }, { name: 'Slate', value: '#475569' },
];

// Bank accounts reuse the existing visual metadata fields used by account storage.
export function bankIconFromVariant(variant?: string) {
  const key = variant?.startsWith('bank-icon:') ? variant.slice(10) : '';
  return Object.prototype.hasOwnProperty.call(BANK_ICONS, key) ? BANK_ICONS[key as BankIcon] : Landmark;
}

export function BankAccountBadge({ variant, color }: { variant?: string; color?: string }) {
  const Icon = bankIconFromVariant(variant);
  const safeColor = color && /^#[0-9a-f]{6}$/i.test(color) ? color : '#2563EB';
  return <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl"
    style={{ color: safeColor, backgroundColor: safeColor + '20' }}><Icon size={18}/></span>;
}

export function BankAccountSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void | Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [color, setColor] = useState(COLORS[0].value);
  const [icon, setIcon] = useState<BankIcon>('landmark');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const SelectedIcon = BANK_ICONS[icon];

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const opening = Number(amount);
    if (!name.trim() || !amount.trim() || !Number.isFinite(opening)) {
      setError('Enter a bank name and a valid initial amount.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await api.createAccount({
        name: name.trim(), institution: name.trim(), type: 'BANK', accountMask: '0000',
        openingBalanceInr: opening, cardColor: color, cardVariant: 'bank-icon:' + icon, includeInTotals: true,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add the account.');
      setSaving(false);
      return;
    }
    onClose();
    void onSaved();
  }

  return <dialog ref={dialog} className="transaction-sheet" aria-labelledby="bank-account-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <form ref={form} onSubmit={submit}>
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 id="bank-account-title" className="text-lg font-semibold">Add bank account</h2>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Cancel adding account"
          className="grid h-9 w-9 place-items-center rounded-full border border-[var(--fw-border)]"><X size={18}/></button>
      </div>
      <div className="grid gap-4">
        <label className="grid gap-1.5 text-sm font-medium">Bank name
          <input autoFocus required maxLength={120} value={name} onChange={e => setName(e.target.value)}
            placeholder="e.g. HDFC Bank" className="fw-input min-h-11 w-full px-3" />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">Initial amount (₹)
          <input required type="number" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)}
            placeholder="0.00" className="fw-input min-h-11 w-full px-3" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">Colour
            <span className="relative flex items-center">
              <span aria-hidden="true" className="pointer-events-none absolute left-3 h-4 w-4 rounded-full" style={{ backgroundColor: color }}/>
              <select value={color} onChange={e => setColor(e.target.value)} className="fw-input min-h-11 w-full pl-9 pr-2">
                {COLORS.map(c => <option key={c.value} value={c.value}>{c.name}</option>)}
              </select>
            </span>
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">Bank icon
            <span className="relative flex items-center">
              <SelectedIcon aria-hidden="true" size={17} className="pointer-events-none absolute left-3"/>
              <select value={icon} onChange={e => setIcon(e.target.value as BankIcon)} className="fw-input min-h-11 w-full pl-9 pr-2">
                {Object.keys(BANK_ICONS).map(key => <option key={key} value={key}>{key[0].toUpperCase() + key.slice(1)}</option>)}
              </select>
            </span>
          </label>
        </div>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="mt-6">
        <SwipeToSave disabled={saving} label="Swipe right to add account" actionLabel="Add account"
          onComplete={() => form.current?.requestSubmit()}/>
      </div>
    </form>
  </dialog>;
}
