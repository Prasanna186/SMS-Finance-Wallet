import { useEffect, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { getNextMonthlyOccurrence, walletDate } from '../../shared/financeEngine';
import { formatCardBillingDate } from '../../shared/cardDateFormat';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (year: number, month: number, day: number) => `${year}-${pad(month + 1)}-${pad(day)}`;

export function CardDatePicker({ label, mode, value, onChange }: {
  label: string; mode: 'monthly' | 'expiry'; value: string; onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const today = walletDate();
  const [todayYear, todayMonth, todayDay] = today.split('-').map(Number);
  const reference = new Date(todayYear, todayMonth - 1, todayDay, 12);
  const nextDate = mode === 'monthly' ? getNextMonthlyOccurrence(Number(value) || 1, reference).isoDate : '';
  const display = mode === 'monthly'
    ? formatCardBillingDate(nextDate)
    : value ? `${MONTHS[Number(value.slice(5, 7)) - 1]} ${value.slice(0, 4)}` : 'Select expiry';
  return <div className="flex min-w-0 flex-col gap-1 text-[11px] font-medium">
    <span>{label}</span>
    <button type="button" aria-label={label + ': ' + display} aria-haspopup="dialog" onClick={() => setOpen(true)}
      className="fw-input flex min-h-10 w-full min-w-0 items-center justify-between gap-1 px-2 text-left text-sm">
      <span className="truncate">{display}</span><CalendarDays size={16} className="shrink-0 text-[var(--fw-secondary)]"/>
    </button>
    {open && <PickerDialog label={label} mode={mode} value={value} today={today} nextDate={nextDate}
      onClose={() => setOpen(false)} onSelect={selected => { onChange(selected); setOpen(false); }}/>}
  </div>;
}

function PickerDialog({ label, mode, value, today, nextDate, onClose, onSelect }: {
  label: string; mode: 'monthly' | 'expiry'; value: string; today: string; nextDate: string;
  onClose: () => void; onSelect: (value: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const initial = mode === 'expiry' && /^\d{4}-\d{2}$/.test(value) ? value : mode === 'monthly' ? nextDate : today;
  const [year, setYear] = useState(Number(initial.slice(0, 4)));
  const [month, setMonth] = useState(Number(initial.slice(5, 7)) - 1);
  const [currentYear, currentMonth] = today.split('-').map(Number);
  const firstMonth = currentYear * 12 + currentMonth - 1;
  const shownMonth = year * 12 + month;
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { if (element?.open) element.close(); previous?.focus(); };
  }, []);
  function moveMonth(delta: number) {
    const next = shownMonth + delta;
    setYear(Math.floor(next / 12)); setMonth(((next % 12) + 12) % 12);
  }
  const start = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const validDates = new Set(Array.from({ length: 31 }, (_, index) =>
    getNextMonthlyOccurrence(index + 1, new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8)), 12)).isoDate));
  return <dialog ref={dialog} className="transaction-sheet card-date-picker" aria-label={label}
    onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}>
    <div className="space-y-3">
      <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">{label}</h3>
        <button type="button" aria-label="Close date picker" onClick={onClose} className="rounded-full p-1"><X size={18}/></button></div>
      <div className="flex items-center justify-between">
        <button type="button" aria-label="Previous" disabled={mode === 'monthly' ? shownMonth <= firstMonth : year <= currentYear}
          onClick={() => mode === 'monthly' ? moveMonth(-1) : setYear(y => y - 1)} className="rounded-lg p-2 disabled:opacity-30"><ChevronLeft size={18}/></button>
        <span className="text-sm font-semibold">{mode === 'monthly' ? `${MONTHS[month]} ${year}` : year}</span>
        <button type="button" aria-label="Next" disabled={mode === 'monthly' ? shownMonth >= firstMonth + 1 : year >= currentYear + 30}
          onClick={() => mode === 'monthly' ? moveMonth(1) : setYear(y => y + 1)} className="rounded-lg p-2 disabled:opacity-30"><ChevronRight size={18}/></button>
      </div>
      {mode === 'expiry' ? <div className="grid grid-cols-3 gap-2">{MONTHS.map((name, index) => {
        const monthValue = `${year}-${pad(index + 1)}`;
        return <button type="button" key={name} disabled={year === currentYear && index + 1 < currentMonth}
          onClick={() => onSelect(monthValue)} className={'rounded-lg border border-[var(--fw-border)] py-2 text-sm disabled:opacity-30 ' + (value === monthValue ? 'bg-[var(--fw-secondary-soft)] text-[var(--fw-secondary)]' : '')}>{name}</button>;
      })}</div> : <>
        <div className="grid grid-cols-7 gap-1 text-center text-xs">
          {['S','M','T','W','T','F','S'].map((name, index) => <span key={'weekday' + index} className="text-[var(--fw-text-muted)]">{name}</span>)}
          {Array.from({ length: start }, (_, index) => <span key={'blank' + index}/>)}
          {Array.from({ length: days }, (_, index) => {
            const day = index + 1, date = iso(year, month, day);
            return <button type="button" key={day} disabled={!validDates.has(date)} onClick={() => onSelect(String(day))}
              className={'aspect-square rounded-lg text-sm disabled:opacity-25 ' + (date === nextDate ? 'bg-[var(--fw-secondary-soft)] font-semibold text-[var(--fw-secondary)]' : 'hover:bg-[var(--fw-surface-subtle)]')}>{day}</button>;
          })}
        </div>
        <button type="button" onClick={() => onSelect('31')} className="w-full rounded-lg border border-[var(--fw-border)] py-2 text-xs text-[var(--fw-secondary)]">Last day of month</button>
      </>}
    </div>
  </dialog>;
}
