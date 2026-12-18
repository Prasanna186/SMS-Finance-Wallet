import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Palette, X } from 'lucide-react';
import { CARD_NETWORKS, type CardNetwork } from '../../shared/cardNetworks';
import { getCreditCardTypesForBank, INDIAN_BANK_NAMES, normalizeCardMonthYear } from '../../shared/financeEngine';
import { api } from '../lib/api';
import { formatInrLiveInput, parseInrInputToNumber } from '../lib/format';
import { SwipeToSave } from './SwipeToSave';
import { CardDatePicker } from './CardDatePicker';
import { BankLogo, bankLogoForName } from './BankLogo';
import type { AccountRecord } from '../../shared/types';
import { cardUtilization } from '../../shared/cardUtilization';

const COLORS = ['#0B1F4D', '#2563EB', '#0F766E', '#15803D', '#7C3AED', '#BE185D', '#B45309', '#334155', '#111827', '#64748B', '#D4AF37', '#D1D5DB'];
const CUSTOM = 'Other / Custom Card';
const CUSTOM_BANK = 'Other bank';
const input = 'fw-input min-h-10 w-full min-w-0 px-2 text-sm';
const field = 'flex min-w-0 flex-col gap-1 text-[11px] font-medium';

export function InsertCardSheet({ onClose, onSaved, editing }: {
  onClose: () => void; onSaved: () => Promise<void>; editing?: AccountRecord;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [holder, setHolder] = useState(editing?.name ?? '');
  const [bank, setBank] = useState(editing?.institution ?? '');
  const [bankChoice, setBankChoice] = useState(() => editing?.institution
    ? INDIAN_BANK_NAMES.includes(editing.institution) ? editing.institution : CUSTOM_BANK : '');
  const [variant, setVariant] = useState(() => editing?.cardVariant
    ? getCreditCardTypesForBank(editing.institution).options.includes(editing.cardVariant) ? editing.cardVariant : CUSTOM : '');
  const [customVariant, setCustomVariant] = useState(editing?.cardVariant ?? '');
  const [color, setColor] = useState(editing?.cardColor ?? COLORS[0]);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [network, setNetwork] = useState<CardNetwork | ''>(editing?.cardNetwork ?? '');
  const [expiry, setExpiry] = useState(() => editing?.validThru && /^\d{2}\/\d{2}$/.test(editing.validThru)
    ? `20${editing.validThru.slice(3)}-${editing.validThru.slice(0, 2)}` : '');
  const [statementDay, setStatementDay] = useState(String(editing?.statementDay ?? 15));
  const [dueDay, setDueDay] = useState(String(editing?.dueDay ?? 5));
  const [limit, setLimit] = useState(() => editing?.creditLimitPaise ? formatInrLiveInput(String(editing.creditLimitPaise / 100)) : '');
  const [available, setAvailable] = useState<string | null>(null);
  const [lastFour, setLastFour] = useState(editing?.accountMask.slice(-4) ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const cardTypes = useMemo(() => getCreditCardTypesForBank(bank).options, [bank]);
  const selectedVariant = cardTypes.includes(variant) ? variant : '';
  const selectedLogo = bankLogoForName(bank);
  const originalUsed = editing ? cardUtilization(editing.currentBalancePaise ?? editing.openingBalancePaise).outstanding : 0;
  const displayedAvailable = available ?? (editing
    ? formatInrLiveInput(String(Math.max(0, Math.round(parseInrInputToNumber(limit) * 100) - originalUsed) / 100)) : limit);

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { if (element?.open) element.close(); previous?.focus(); };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const limitPaise = Math.round(parseInrInputToNumber(limit) * 100);
    const availablePaise = Math.round(parseInrInputToNumber(displayedAvailable) * 100);
    const validThru = /^\d{4}-\d{2}$/.test(expiry)
      ? normalizeCardMonthYear(expiry.slice(5, 7) + '/' + expiry.slice(2, 4)) : undefined;
    const cardVariant = selectedVariant === CUSTOM ? customVariant.trim() : selectedVariant;
    if (!holder.trim() || !bank.trim() || !cardVariant || !network || !validThru || !/^\d{4}$/.test(lastFour) ||
      !Number.isSafeInteger(limitPaise) || limitPaise <= 0 || !Number.isSafeInteger(availablePaise) ||
      availablePaise < 0 || availablePaise > limitPaise) {
      setError('Check the card details and available limit.');
      return;
    }
    setSaving(true); setError('');
    try {
      const details = { name: holder.trim(), institution: bank.trim(), accountMask: lastFour,
        cardVariant, cardColor: color, cardNetwork: network, validThru, creditLimitInr: limitPaise / 100,
        statementDay: Number(statementDay), dueDay: Number(dueDay) };
      if (editing) {
        await api.updateAccount(editing.id, details);
        if (available !== null) {
          try { await api.reconcileAccount(editing.id, -(limitPaise - availablePaise) / 100); }
          catch (err) {
            await onSaved();
            throw new Error('Card details were saved, but the balance adjustment failed. Please retry the adjustment.', { cause: err });
          }
        }
      } else {
        await api.createAccount({ ...details, type: 'CREDIT_CARD',
          openingBalanceInr: -(limitPaise - availablePaise) / 100, includeInTotals: true });
      }
      onClose();
      await onSaved();
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to insert card.'); }
    finally { setSaving(false); }
  }

  return <dialog ref={dialog} className="transaction-sheet insert-card-dialog" aria-labelledby="insert-card-title"
    onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}>
    <form ref={form} onSubmit={submit} className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h2 id="insert-card-title" className="text-lg font-semibold">{editing ? 'Edit card' : 'Insert card'}</h2>
        <button type="button" aria-label="Cancel" disabled={saving} onClick={onClose} className="sheet-close"><X size={20}/></button>
      </div>
      <div className="grid grid-cols-2 items-end gap-2">
        <label className={field}>Card holder name<input autoFocus required maxLength={120} value={holder} onChange={e => setHolder(e.target.value)} className={input}/></label>
        <label className={field}><span className="flex items-center gap-1">Bank name {selectedLogo && <BankLogo slug={selectedLogo.slug} size={14}/>}</span>
          <select required value={bankChoice} onChange={e => {
            const choice = e.target.value; setBankChoice(choice); setBank(choice === CUSTOM_BANK ? '' : choice); setVariant('');
          }} className={input}>
            <option value="">Select bank</option>{INDIAN_BANK_NAMES.map(item => <option key={item}>{item}</option>)}<option>{CUSTOM_BANK}</option>
          </select>
        </label>
      </div>
      {bankChoice === CUSTOM_BANK && <label className={field}>Bank name<input required maxLength={120} value={bank}
        onChange={e => { setBank(e.target.value); setVariant(''); }} className={input}/></label>}
      <div className="grid grid-cols-2 items-end gap-2">
        <label className={field}>Card type<select required value={selectedVariant} onChange={e => setVariant(e.target.value)} className={input}>
          <option value="">Select type</option>{cardTypes.map(item => <option key={item}>{item}</option>)}
        </select></label>
        <label className={field}><span>Last 4 digits</span><input required inputMode="numeric" maxLength={4} value={lastFour} onChange={e => setLastFour(e.target.value.replace(/\D/g, ''))} className={input}/></label>
      </div>
      {selectedVariant === CUSTOM && <label className={field}>Card type name<input required maxLength={120} value={customVariant} onChange={e => setCustomVariant(e.target.value)} className={input}/></label>}
      <div className="grid grid-cols-2 items-end gap-2">
        <label className={field}>Card network<select required value={network} onChange={e => setNetwork(e.target.value as CardNetwork)} className={input}>
          <option value="">Select network</option>{CARD_NETWORKS.map(item => <option key={item}>{item}</option>)}
        </select></label>
        <CardDatePicker label="Expiry date" mode="expiry" value={expiry} onChange={setExpiry}/>
      </div>
      <div className="grid grid-cols-2 items-end gap-2">
        <CardDatePicker label="Bill generation" mode="monthly" value={statementDay} onChange={setStatementDay}/>
        <CardDatePicker label="Next due date" mode="monthly" value={dueDay} onChange={setDueDay}/>
      </div>
      <div className="grid grid-cols-3 items-end gap-2">
        <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium"><span>Credit limit</span><input required inputMode="decimal" value={limit} onChange={e => setLimit(formatInrLiveInput(e.target.value))} className={input}/></label>
        <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium"><span>Available limit</span><input required inputMode="decimal" value={displayedAvailable} onChange={e => setAvailable(formatInrLiveInput(e.target.value))} className={input}/></label>
        <div className={field}><span>Color</span>
          <button type="button" aria-expanded={paletteOpen} onClick={() => setPaletteOpen(open => !open)} className={input + ' flex items-center gap-2'}>
            <span className="size-5 rounded-md border border-[var(--fw-border)]" style={{ backgroundColor: color }}/><Palette size={17}/>
          </button>
        </div>
      </div>
      {paletteOpen && <div className="grid grid-cols-6 gap-2 rounded-xl border border-[var(--fw-border)] p-2" aria-label="Card color palette">
        {COLORS.map(item => <button key={item} type="button" aria-label={'Color ' + item} aria-pressed={color === item}
          onClick={() => { setColor(item); setPaletteOpen(false); }} className={'h-8 rounded-md border ' + (color === item ? 'ring-2 ring-[var(--fw-secondary)]' : 'border-[var(--fw-border)]')} style={{ backgroundColor: item }}/>)}
        <label className="col-span-6 flex items-center gap-2 text-xs">Custom color<input type="color" value={color} onChange={e => setColor(e.target.value)} className="h-8 w-10"/></label>
      </div>}
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
      {editing && available !== null && <p className="text-[11px] text-[var(--fw-text-muted)]">Changing available limit records a balance adjustment.</p>}
      <SwipeToSave disabled={saving} label={editing ? 'Swipe right to save changes' : 'Swipe right to insert card'}
        actionLabel={editing ? 'Save changes' : 'Insert card'} onComplete={() => form.current?.requestSubmit()}/>
    </form>
  </dialog>;
}
