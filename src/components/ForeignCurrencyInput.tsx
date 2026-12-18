import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { FOREIGN_CURRENCY_NAMES, foreignToPaise, searchForeignCurrencies, type ForeignCurrency } from '../../shared/foreignCurrency';
import { formatInrFromPaise } from '../lib/format';

export function ForeignCurrencyInput({ onApply }: { onApply: (paise: number, details: string) => void }) {
  const [currency, setCurrency] = useState<ForeignCurrency>('USD');
  const [amount, setAmount] = useState('');
  const [rate, setRate] = useState('');
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [query, setQuery] = useState('');
  const currencyPicker = useRef<HTMLDivElement>(null);
  const currencyTrigger = useRef<HTMLButtonElement>(null);
  const pickerId = useId();
  const matches = searchForeignCurrencies(query);
  useEffect(() => {
    if (!currencyOpen) return;
    function outside(event: PointerEvent) {
      if (!currencyPicker.current?.contains(event.target as Node)) setCurrencyOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [currencyOpen]);
  const converted = foreignToPaise(amount, rate);
  return <details className="rounded-xl border border-[var(--fw-border)] p-3">
    <summary className="cursor-pointer text-sm font-medium">Foreign currency expense or income</summary>
    <p className="my-2 text-xs opacity-75">Enter the original amount and the INR value of one currency unit. The wallet records the converted INR amount.</p>
    <div className="grid gap-2 sm:grid-cols-3">
      <div ref={currencyPicker} className="min-w-0 text-xs" onKeyDown={e => {
        if (e.key === 'Escape' && currencyOpen) {
          e.preventDefault(); e.stopPropagation(); setCurrencyOpen(false); currencyTrigger.current?.focus();
        }
      }}>
        <span id={pickerId + '-label'}>Currency</span>
        <button ref={currencyTrigger} type="button" aria-labelledby={pickerId + '-label ' + pickerId + '-value'}
          aria-expanded={currencyOpen} aria-controls={pickerId + '-options'}
          onClick={() => { setCurrencyOpen(open => !open); setQuery(''); }}
          className="fw-input mt-1 flex min-h-11 w-full items-center gap-2 px-2 text-left">
          <span id={pickerId + '-value'} className="min-w-0 flex-1 truncate">{currency} · {FOREIGN_CURRENCY_NAMES[currency]}</span>
          <ChevronDown size={16} className={'shrink-0 ' + (currencyOpen ? 'rotate-180' : '')}/>
        </button>
        {currencyOpen && <div id={pickerId + '-options'} className="mt-1 rounded-xl border border-[var(--fw-border)] bg-[var(--fw-surface)] p-2">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[var(--fw-text-muted)]"/>
            <input autoFocus type="search" aria-label="Search currencies" placeholder="Search currencies" value={query}
              onChange={e => setQuery(e.target.value)} className="fw-input min-h-10 w-full pl-8 pr-2"/>
          </div>
          <div className="mt-1 max-h-40 overflow-y-auto">
            {matches.map(code => <button key={code} type="button" aria-pressed={currency === code}
              onClick={() => {
                if (code !== currency) setRate('');
                setCurrency(code); setCurrencyOpen(false); currencyTrigger.current?.focus();
              }}
              className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-[var(--fw-surface-subtle)]">
              <span className="min-w-0 flex-1">{code} · {FOREIGN_CURRENCY_NAMES[code]}</span>
              {currency === code && <Check size={15} className="shrink-0 text-[var(--fw-secondary)]"/>}
            </button>)}
            {!matches.length && <p className="px-2 py-3 text-[var(--fw-text-muted)]">No currencies found.</p>}
          </div>
        </div>}
      </div>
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
