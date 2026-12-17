import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { api } from '../lib/api';
import { SwipeToSave } from './SwipeToSave';
import { BankLogo, bankLogos, bankLogoForName, bankLogoFromVariant } from './BankLogo';
import type { AccountRecord } from '../../shared/types';

const COLORS = [
  { name: 'Blue', value: '#2563EB' }, { name: 'Teal', value: '#0F766E' },
  { name: 'Purple', value: '#7C3AED' }, { name: 'Rose', value: '#BE185D' },
  { name: 'Green', value: '#15803D' }, { name: 'Slate', value: '#475569' },
];

export function BankAccountSheet({ account, onClose, onSaved }: {
  account?: AccountRecord; onClose: () => void; onSaved: () => void | Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const logoDropdown = useRef<HTMLDivElement>(null);
  const logoTrigger = useRef<HTMLButtonElement>(null);
  const [name, setName] = useState(account?.name ?? '');
  const [amount, setAmount] = useState(account ? String(account.openingBalancePaise / 100) : '');
  const [color, setColor] = useState(account?.cardColor ?? COLORS[0].value);
  const [logo, setLogo] = useState<string | undefined>(() => account ? bankLogoFromVariant(account.cardVariant, account.institution)?.slug : undefined);
  const [logoSearch, setLogoSearch] = useState('');
  const [logosOpen, setLogosOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const search = logoSearch.trim().toLowerCase();
  const searchAlias = bankLogoForName(search)?.slug;
  const matchingLogos = bankLogos.filter(bank => !search || bank.slug === searchAlias ||
    bank.name.toLowerCase().includes(search) || bank.slug.includes(search));

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  useEffect(() => {
    if (!logosOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!logoDropdown.current?.contains(event.target as Node)) setLogosOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [logosOpen]);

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
      if (account) {
        await api.updateAccount(account.id, {
          name: name.trim(),
          institution: account.name === account.institution ? name.trim() : account.institution,
          cardColor: color, cardVariant: logo ? 'bank-logo:' + logo : null,
        });
      } else {
        // Reuse the existing account visual metadata for bank logos and colours.
        await api.createAccount({
          name: name.trim(), institution: name.trim(), type: 'BANK', accountMask: '0000',
          openingBalanceInr: opening, cardColor: color, cardVariant: logo ? 'bank-logo:' + logo : undefined, includeInTotals: true,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the account.');
      setSaving(false);
      return;
    }
    onClose();
    void onSaved();
  }

  return <dialog ref={dialog} className="transaction-sheet bank-account-sheet" aria-labelledby="bank-account-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <form ref={form} onSubmit={submit}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="bank-account-title" className="text-lg font-semibold">{account ? 'Edit account' : 'Add bank account'}</h2>
        <button type="button" onClick={onClose} disabled={saving} aria-label="Cancel account form"
          className="grid h-9 w-9 place-items-center rounded-full border border-[var(--fw-border)]"><X size={18}/></button>
      </div>
      <div className="grid gap-3">
        <label className="grid gap-1.5 text-sm font-medium">{account ? 'Account name' : 'Bank name'}
          <input autoFocus required maxLength={120} value={name} onChange={e => {
            setName(e.target.value);
            if (!account) setLogo(bankLogoForName(e.target.value)?.slug);
          }} placeholder="e.g. HDFC Bank" className="fw-input min-h-11 w-full px-3" />
        </label>
        <label className="grid gap-1.5 text-sm font-medium"><span>Initial amount (₹){account ? ' · Read-only' : ''}</span>
          <input required readOnly={!!account} type="number" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)}
            placeholder="0.00" className="fw-input min-h-11 w-full px-3 read-only:opacity-70" />
        </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">Colour
            <span className="relative flex items-center">
              <span aria-hidden="true" className="pointer-events-none absolute left-3 h-4 w-4 rounded-full" style={{ backgroundColor: color }}/>
              <select value={color} onChange={e => setColor(e.target.value)} className="fw-input min-h-11 w-full pl-9 pr-2">
                {!COLORS.some(c => c.value.toLowerCase() === color.toLowerCase()) && <option value={color}>Custom</option>}
                {COLORS.map(c => <option key={c.value} value={c.value}>{c.name}</option>)}
              </select>
            </span>
          </label>
        <div ref={logoDropdown} className="grid min-w-0 gap-1.5 text-sm font-medium"
          onKeyDown={event => {
            if (event.key === 'Escape' && logosOpen) {
              event.preventDefault();
              event.stopPropagation();
              setLogosOpen(false);
              logoTrigger.current?.focus();
            }
          }}>
          <span id="bank-logo-label">Select bank logo</span>
          <button ref={logoTrigger} type="button" aria-labelledby="bank-logo-label" aria-expanded={logosOpen} aria-controls="bank-logo-options"
            onClick={() => { setLogosOpen(open => !open); setLogoSearch(''); }}
            className="fw-input flex min-h-11 items-center gap-2 px-3">
            <BankLogo slug={logo} size={24}/>
            <span className="flex-1 truncate text-left text-sm">{bankLogos.find(bank => bank.slug === logo)?.name ?? 'Select a bank logo'}</span>
            <ChevronDown size={16} className={logosOpen ? 'rotate-180' : ''}/>
          </button>
          {logosOpen && <div id="bank-logo-options" className="rounded-xl border border-[var(--fw-border)] p-2">
            <input autoFocus type="search" aria-label="Search bank logos" placeholder="Search banks"
              value={logoSearch} onChange={event => setLogoSearch(event.target.value)}
              className="fw-input mb-2 min-h-10 w-full px-3 text-sm"/>
            <div className="grid max-h-36 gap-1 overflow-y-auto">
            {matchingLogos.map(bank => <button key={bank.slug} type="button" aria-pressed={logo === bank.slug}
              onClick={() => {
                setLogo(bank.slug);
                if (!name.trim()) setName(bank.name);
                setLogosOpen(false);
                logoTrigger.current?.focus();
              }}
              className={`flex min-w-0 items-center gap-2 rounded-lg border p-1.5 text-left text-xs ${logo === bank.slug ? 'border-[var(--fw-secondary)] bg-[var(--fw-secondary-soft)]' : 'border-transparent hover:bg-[var(--fw-surface-subtle)]'}`}>
              <BankLogo slug={bank.slug} size={26}/><span className="min-w-0 flex-1">{bank.name}</span>
              {logo === bank.slug && <Check size={13} className="shrink-0 text-[var(--fw-secondary)]"/>}
            </button>)}
            {matchingLogos.length === 0 && <p className="p-2 text-xs text-[var(--fw-text-muted)]">No matching banks.</p>}
            </div>
          </div>}
        </div>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      <div className="mt-4">
        <SwipeToSave disabled={saving} label={account ? 'Swipe right to save changes' : 'Swipe right to add account'} actionLabel={account ? 'Save changes' : 'Add account'}
          onComplete={() => form.current?.requestSubmit()}/>
      </div>
    </form>
  </dialog>;
}
