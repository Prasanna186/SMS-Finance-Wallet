import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { billCalendarEvents, calendarMonthDays, shiftCalendarMonth, type BillCalendarEvent } from '../../shared/billCalendar.ts';
import type { AccountRecord, LoanRecord, RecurringPaymentRecord } from '../../shared/types.ts';
import { api } from '../lib/api.ts';
import { formatInrFromPaise, formatShortDate } from '../lib/format.ts';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LABELS: Record<BillCalendarEvent['kind'], string> = {
  RECURRING: 'Recurring', CARD_DUE: 'Card payment due', CARD_EMI: 'Card EMI', LOAN_EMI: 'Loan EMI',
};
const COLORS: Record<BillCalendarEvent['kind'], string> = {
  RECURRING: 'bg-blue-500', CARD_DUE: 'bg-amber-500', CARD_EMI: 'bg-purple-500', LOAN_EMI: 'bg-emerald-500',
};

export function BillCalendar({ recurring, accounts, today, hideBalances, dateFormat, loanRevision = 0 }: {
  recurring: RecurringPaymentRecord[];
  accounts: AccountRecord[];
  today: string;
  hideBalances: boolean;
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  loanRevision?: number;
}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);
  const [kind, setKind] = useState<'ALL' | BillCalendarEvent['kind']>('ALL');
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [loanError, setLoanError] = useState(false);
  const loadLoans = useCallback(async () => {
    try { setLoans(await api.getLoans()); setLoanError(false); }
    catch { setLoans([]); setLoanError(true); }
  }, []);
  useEffect(() => { void loadLoans(); }, [loadLoans, loanRevision]);
  const days = useMemo(() => calendarMonthDays(month), [month]);
  const events = useMemo(() => billCalendarEvents(month, today, recurring, accounts, loans), [month, today, recurring, accounts, loans]);
  const visible = useMemo(() => events.filter(e => kind === 'ALL' || e.kind === kind), [events, kind]);
  const byDate = useMemo(() => {
    const map = new Map<string, BillCalendarEvent[]>();
    for (const event of visible) map.set(event.date, [...(map.get(event.date) ?? []), event]);
    return map;
  }, [visible]);
  const total = events.filter(e => e.kind === 'RECURRING').reduce((sum, e) => sum + (e.amountPaise ?? 0), 0);
  const monthLabel = new Date(month + '-01T12:00:00Z').toLocaleDateString('en-IN', {
    month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  const navigate = (offset: number) => {
    const next = shiftCalendarMonth(month, offset);
    setMonth(next);
    setSelected(next + '-01');
  };
  const goToday = () => { setMonth(today.slice(0, 7)); setSelected(today); };
  const selectedEvents = byDate.get(selected) ?? [];
  return (
    <section className="fw-card space-y-4 p-4 sm:p-5" aria-label="Bill calendar">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold">Bill Calendar</h2>
          <p className="text-xs text-[var(--fw-text-muted)]">Scheduled bills, card dates and loan installments.</p>
        </div>
        <button type="button" onClick={goToday} className="fw-btn-secondary px-3 py-1.5 text-xs">Today</button>
      </div>
      {loanError && <p role="alert" className="text-xs text-[var(--fw-text-muted)]">Loan dates could not be loaded. <button type="button" className="underline" onClick={() => void loadLoans()}>Retry</button></p>}
      <div className="flex items-center justify-between gap-2">
        <button type="button" onClick={() => navigate(-1)} aria-label="Previous month" className="fw-btn-secondary p-2"><ChevronLeft size={17} /></button>
        <h3 className="font-semibold" aria-live="polite">{monthLabel}</h3>
        <button type="button" onClick={() => navigate(1)} aria-label="Next month" className="fw-btn-secondary p-2"><ChevronRight size={17} /></button>
      </div>
      <label className="flex items-center gap-2 text-xs text-[var(--fw-text-muted)]">
        Show
        <select value={kind} onChange={e => setKind(e.target.value as typeof kind)} className="fw-input px-2 py-1.5 text-xs">
          <option value="ALL">All bills</option>
          <option value="RECURRING">Recurring</option>
          <option value="CARD_DUE">Card payments</option>
          <option value="CARD_EMI">Card EMIs</option>
          <option value="LOAN_EMI">Loan EMIs</option>
        </select>
      </label>
      <div className="grid grid-cols-7 gap-1">
        {WEEKDAYS.map(d => <div key={d} className="py-1 text-center text-[10px] text-[var(--fw-text-muted)] sm:text-xs">{d}</div>)}
        {days.map((day, index) => {
          if (!day) return <div key={'empty-' + index} />;
          const items = byDate.get(day) ?? [];
          return (
            <button key={day} type="button" onClick={() => setSelected(day)} aria-pressed={selected === day}
              aria-label={day + ', ' + items.length + ' bills'} aria-current={day === today ? 'date' : undefined}
              className={'flex min-h-[43px] flex-col items-center justify-center gap-1 rounded-lg border text-xs sm:min-h-[54px] ' +
                (selected === day ? 'border-blue-500 bg-blue-500/15 font-semibold' : 'border-slate-400/20 hover:bg-slate-400/10')}>
              <span>{Number(day.slice(-2))}</span>
              <span className="flex h-1.5 gap-0.5">
                {[...new Set(items.map(e => e.kind))].map(k => <span key={k} className={'h-1.5 w-1.5 rounded-full ' + COLORS[k]} />)}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--fw-text-muted)]">
        {(Object.keys(LABELS) as BillCalendarEvent['kind'][]).map(k => (
          <span key={k} className="inline-flex items-center gap-1.5"><span className={'h-2 w-2 rounded-full ' + COLORS[k]} />{LABELS[k]}</span>
        ))}
      </div>
      <p className="text-xs text-[var(--fw-text-muted)]">
        Monthly recurring total · <strong>{formatInrFromPaise(total, hideBalances)}</strong>
      </p>
      <div className="space-y-2 border-t border-slate-400/20 pt-3">
        <h3 className="text-sm font-semibold">{formatShortDate(selected, dateFormat)}</h3>
        {selectedEvents.length === 0 ? <p className="text-xs text-[var(--fw-text-muted)]">No scheduled bills for this day.</p> :
          selectedEvents.map(event => (
            <div key={event.id} className="flex items-start justify-between gap-3 rounded-lg bg-slate-400/10 p-2.5 text-sm">
              <div>
                <p className="font-medium">{event.title}</p>
                <p className="text-xs text-[var(--fw-text-muted)]">{LABELS[event.kind]}{event.overdue ? ' · Overdue' : event.projected ? ' · Projected' : ''}</p>
              </div>
              <span className="text-xs font-semibold">{event.amountPaise === undefined ? 'Check statement' : formatInrFromPaise(event.amountPaise, hideBalances)}</span>
            </div>
          ))}
      </div>
      <p className="text-[11px] text-[var(--fw-text-muted)]">Future dates and loan amounts are estimates from your current schedules. Card payment amounts come from your statement.</p>
    </section>
  );
}
