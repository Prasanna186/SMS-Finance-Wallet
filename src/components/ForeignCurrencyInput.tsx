import { useState } from 'react';
import { FOREIGN_CURRENCIES, foreignToPaise, type ForeignCurrency } from '../../shared/foreignCurrency';
import { formatInrFromPaise } from '../lib/format';

export function ForeignCurrencyInput({ onApply }: { onApply: (paise: number, details: string) => void }) {
  const [currency, setCurrency] = useState<ForeignCurrency>('USD');
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('');
  const converted = foreignToPaise(amount, rate);
  return <details className="rounded-xl border border-[var(--fw-border)] p-3">
    <summary className="cursor-pointer text-sm font-medium">Foreign currency expense or income</summary>
    <p className="my-2 text-xs opacity-75">Enter the original amount and the INR value of one currency unit. The wallet records the converted INR amount.</p>
    <div className="grid gap-2 sm:grid-cols-3">
      <label className="text-xs">Currency<select className="fw-input mt-1 block min-h-11 w-full px-2"
        value={currency} onChange={e => setCurrency(e.target.value as ForeignCurrency)}>
        {FOREIGN_CURRENCIES.map(c => <option key={c}>{c}</option>)}
      </select></label>
      <label className="text-xs">Original amount<input className="fw-input mt-1 block min-h-11 w-full px-2" inputMode="decimal"
        value={amount} onChange={e => setAmount(e.target.value)} placeholder="10.00" /></label>
      <label className="text-xs">INR per {currency}<input className="fw-input mt-1 block min-h-11 w-full px-2" inputMode="decimal"
        value={rate} onChange={e => setRate(e.target.value)} placeholder="Rate" /></label>
    </div>
    <button type="button" className="fw-btn-secondary mt-3 min-h-11 px-3" disabled={converted === null}
      onClick={() => { if (converted !== null) onApply(converted, `Original: ${currency} ${amount.trim()} at INR ${rate.trim()} per ${currency}.`); }}>
      {converted === null ? 'Apply conversion' : `Use ${formatInrFromPaise(converted)}`}
    </button>
  </details>;
}
