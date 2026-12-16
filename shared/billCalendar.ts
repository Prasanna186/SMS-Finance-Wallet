import type { AccountRecord, LoanRecord, RecurrenceFrequency, RecurringPaymentRecord } from './types.ts';
import { estimateLoanSchedule, isLoanDate } from './loans.ts';
import { nextRecurringDate } from './recurring.ts';

export interface BillCalendarEvent {
  id: string;
  date: string;
  title: string;
  kind: 'RECURRING' | 'CARD_DUE' | 'CARD_EMI' | 'LOAN_EMI';
  amountPaise?: number;
  accountId?: string;
  overdue: boolean;
  projected: boolean;
}

const DAY = 86_400_000;
const MONTHS: Record<Exclude<RecurrenceFrequency, 'DAILY' | 'WEEKLY'>, number> = {
  MONTHLY: 1, QUARTERLY: 3, HALF_YEARLY: 6, YEARLY: 12,
};

function parseDate(date: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const d = new Date(date + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === date ? d : null;
}

function iso(d: Date): string { return d.toISOString().slice(0, 10); }

export function shiftCalendarMonth(month: string, offset: number): string {
  const d = parseDate(month + '-01');
  if (!d || !Number.isInteger(offset)) throw new Error('Invalid calendar month.');
  d.setUTCMonth(d.getUTCMonth() + offset);
  return iso(d).slice(0, 7);
}

export function calendarMonthDays(month: string): Array<string | null> {
  const first = parseDate(month + '-01');
  if (!first) throw new Error('Invalid calendar month.');
  const next = new Date(first);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const leading = (first.getUTCDay() + 6) % 7;
  const count = Math.round((next.getTime() - first.getTime()) / DAY);
  const cells: Array<string | null> = Array(leading).fill(null);
  for (let i = 0; i < count; i++) cells.push(iso(new Date(first.getTime() + i * DAY)));
  while (cells.length % 7) cells.push(null);
  return cells;
}

function occurrence(start: Date, frequency: RecurrenceFrequency, index: number): Date {
  if (frequency === 'DAILY' || frequency === 'WEEKLY') {
    return new Date(start.getTime() + index * DAY * (frequency === 'DAILY' ? 1 : 7));
  }
  const d = new Date(start);
  let day = d.getUTCDate();
  const step = MONTHS[frequency];
  // Match the schedule's repeated month-end clamping when payments advance.
  for (let i = 1; i <= Math.min(index, 48) && day > 28; i++) {
    const target = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + step * i + 1, 0));
    day = Math.min(day, target.getUTCDate());
  }
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + step * index);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

export function billCalendarEvents(
  month: string, today: string, recurring: RecurringPaymentRecord[], accounts: AccountRecord[], loans: LoanRecord[] = []
): BillCalendarEvent[] {
  const first = parseDate(month + '-01');
  const now = parseDate(today);
  const nextMonth = parseDate(shiftCalendarMonth(month, 1) + '-01');
  if (!first || !now || !nextMonth) throw new Error('Invalid calendar range.');
  const end = new Date(nextMonth.getTime() - DAY);
  const events: BillCalendarEvent[] = [];
  for (const r of recurring) {
    const start = parseDate(r.nextDueDate);
    if (!r.active || !start) continue;
    const add = (d: Date, overdue: boolean, projected: boolean) => {
      const date = iso(d);
      if (d < first || d > end) return;
      events.push({ id: 'rec:' + r.id + ':' + date, date, title: r.name, kind: 'RECURRING',
        amountPaise: r.amountPaise, accountId: r.accountId, overdue, projected });
    };
    if (start < now) add(start, true, false);
    const lower = new Date(Math.max(first.getTime(), now.getTime(), start.getTime()));
    if (lower > end) continue;
    let index: number;
    if (r.frequency === 'DAILY' || r.frequency === 'WEEKLY') {
      index = Math.max(0, Math.ceil((lower.getTime() - start.getTime()) / (DAY * (r.frequency === 'DAILY' ? 1 : 7))));
    } else {
      const diff = (lower.getUTCFullYear() - start.getUTCFullYear()) * 12 + lower.getUTCMonth() - start.getUTCMonth();
      index = Math.max(0, Math.floor(diff / MONTHS[r.frequency]));
    }
    for (let d = occurrence(start, r.frequency, index); d <= end; d = occurrence(start, r.frequency, ++index)) {
      if (d >= lower) add(d, false, index > 0);
    }
  }
  for (const card of accounts) {
    if (card.type !== 'CREDIT_CARD' || card.archived) continue;
    for (const [kind, day] of [['CARD_DUE', card.dueDay], ['CARD_EMI', card.emiDay]] as const) {
      if (!day || !Number.isInteger(day) || day < 1 || day > 28) continue;
      const date = month + '-' + String(day).padStart(2, '0');
      if (date < today) continue;
      events.push({ id: kind + ':' + card.id + ':' + date, date, title: card.name, kind,
        accountId: card.id, overdue: false, projected: true,
        ...(kind === 'CARD_EMI' && card.emiAmountPaise ? { amountPaise: card.emiAmountPaise } : {}) });
    }
  }
  for (const loan of loans) {
    if (loan.outstandingPaise <= 0 || !isLoanDate(loan.nextDueDate)) continue;
    const schedule = estimateLoanSchedule(loan.outstandingPaise, loan.annualRatePct, loan.emiPaise);
    let date = loan.nextDueDate;
    const count = Math.max(1, schedule.rows.length);
    for (let index = 0; index < count && date <= iso(end); index++) {
      if (date >= iso(first) && (index === 0 || date >= today)) {
        events.push({ id: 'loan:' + loan.id + ':' + date, date, title: loan.name, kind: 'LOAN_EMI',
          amountPaise: schedule.rows[index]?.paymentPaise ?? loan.emiPaise,
          overdue: index === 0 && date < today, projected: index > 0 });
      }
      date = nextRecurringDate(date, 'MONTHLY');
    }
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}
