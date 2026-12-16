import type { LoanPayment, LoanRecord } from './types.ts';
import { nextRecurringDate } from './recurring.ts';

export const MAX_LOAN_MONTHS = 600;
export type LoanDetails = Pick<LoanRecord, 'name' | 'principalPaise' | 'outstandingPaise' | 'annualRatePct' | 'emiPaise' | 'tenureMonths' | 'nextDueDate'>;

export function validateLoanDetails(input: LoanDetails): LoanDetails {
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : '';
  const money = [input.principalPaise, input.outstandingPaise, input.emiPaise];
  if (!name || !money.every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000_000_000) ||
      input.principalPaise <= 0 || input.emiPaise <= 0 || input.outstandingPaise > input.principalPaise ||
      !Number.isFinite(input.annualRatePct) || input.annualRatePct < 0 || input.annualRatePct > 100 ||
      !Number.isInteger(input.tenureMonths) || input.tenureMonths < 1 || input.tenureMonths > MAX_LOAN_MONTHS ||
      !isLoanDate(input.nextDueDate)) throw new Error('Check the loan name, balances, rate, tenure and next due date.');
  return { name, principalPaise: input.principalPaise, outstandingPaise: input.outstandingPaise,
    annualRatePct: input.annualRatePct, emiPaise: input.emiPaise, tenureMonths: input.tenureMonths, nextDueDate: input.nextDueDate };
}
export function isLoanDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function loanReminderDates(loans: LoanRecord[]): string[] {
  return [...new Set(loans.filter(loan => loan.outstandingPaise > 0 && isLoanDate(loan.nextDueDate))
    .map(loan => loan.nextDueDate))].sort();
}

export interface LoanInstallmentProjection {
  loanId: string;
  name: string;
  dueDate: string;
  amountPaise: number;
  projected: boolean;
}

export function loanInstallmentsThrough(loans: LoanRecord[], endDate: string, today: string): LoanInstallmentProjection[] {
  if (!isLoanDate(endDate) || !isLoanDate(today) || endDate < today) throw new Error('Invalid projection range.');
  const events: LoanInstallmentProjection[] = [];
  for (const loan of loans) {
    if (loan.outstandingPaise <= 0 || !isLoanDate(loan.nextDueDate)) continue;
    const schedule = estimateLoanSchedule(loan.outstandingPaise, loan.annualRatePct, loan.emiPaise);
    let dueDate = loan.nextDueDate;
    for (let i = 0; i < Math.max(1, schedule.rows.length) && dueDate <= endDate; i++) {
      events.push({ loanId: loan.id, name: loan.name, dueDate, amountPaise: schedule.rows[i]?.paymentPaise ?? loan.emiPaise, projected: i > 0 });
      dueDate = nextRecurringDate(dueDate, 'MONTHLY');
      // Past unrecorded installments are not assumed paid. Keep the next saved
      // installment overdue and resume projections at the next calendar date.
      for (let skipped = 0; dueDate < today && skipped < 1200; skipped++) dueDate = nextRecurringDate(dueDate, 'MONTHLY');
      if (dueDate < today) break;
    }
  }
  return events.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.loanId.localeCompare(b.loanId));
}

export function estimateLoanSchedule(outstandingPaise: number, annualRatePct: number, emiPaise: number) {
  if (![outstandingPaise, annualRatePct, emiPaise].every(Number.isFinite) ||
      outstandingPaise < 0 || annualRatePct < 0 || annualRatePct > 100 || emiPaise <= 0) {
    throw new Error('Enter a valid balance, interest rate and EMI.');
  }
  let balance = Math.round(outstandingPaise);
  let interestTotalPaise = 0;
  const rows: Array<{ month: number; paymentPaise: number; principalPaise: number; interestPaise: number; balancePaise: number }> = [];
  const rate = annualRatePct / 1200;
  while (balance > 0 && rows.length < MAX_LOAN_MONTHS) {
    const interestPaise = Math.round(balance * rate);
    if (emiPaise <= interestPaise) return { monthsRemaining: null, interestTotalPaise: null, rows, warning: 'EMI does not cover monthly interest.' };
    const paymentPaise = Math.min(Math.round(emiPaise), balance + interestPaise);
    const principalPaise = paymentPaise - interestPaise;
    balance -= principalPaise;
    interestTotalPaise += interestPaise;
    rows.push({ month: rows.length + 1, paymentPaise, principalPaise, interestPaise, balancePaise: balance });
  }
  return { monthsRemaining: balance === 0 ? rows.length : null,
    interestTotalPaise: balance === 0 ? interestTotalPaise : null, rows,
    warning: balance > 0 ? 'Repayment exceeds the 600-month estimate limit.' : undefined };
}

export function suggestedEmi(principalPaise: number, annualRatePct: number, months: number): number {
  if (!Number.isSafeInteger(principalPaise) || principalPaise <= 0 || !Number.isFinite(annualRatePct) ||
      annualRatePct < 0 || annualRatePct > 100 || !Number.isInteger(months) || months < 1 || months > MAX_LOAN_MONTHS) return 0;
  const r = annualRatePct / 1200;
  return Math.ceil(r === 0 ? principalPaise / months : principalPaise * r / (1 - Math.pow(1 + r, -months)));
}

export function estimatedPayoffDate(nextDueDate: string, months: number | null): string | null {
  if (!isLoanDate(nextDueDate) || months === null || !Number.isInteger(months) || months < 1 || months > MAX_LOAN_MONTHS) return null;
  let date = nextDueDate;
  for (let i = 1; i < months; i++) date = nextRecurringDate(date, 'MONTHLY');
  return date;
}

export function recordLoanInstallment(loan: LoanRecord, amountPaise: number, date: string, id: string): LoanRecord {
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0 || !isLoanDate(date) || !isLoanDate(loan.nextDueDate) ||
      loan.outstandingPaise <= 0 || !Number.isFinite(loan.annualRatePct) || loan.annualRatePct < 0 || loan.annualRatePct > 100) {
    throw new Error('Enter a valid installment amount and date.');
  }
  const interestPaise = Math.round(loan.outstandingPaise * loan.annualRatePct / 1200);
  if (amountPaise <= interestPaise || amountPaise > loan.outstandingPaise + interestPaise) {
    throw new Error('Payment must cover interest and cannot exceed the estimated payoff.');
  }
  if (loan.payments.length >= MAX_LOAN_MONTHS) throw new Error('Payment history limit reached.');
  const payment: LoanPayment = { id, date, dueDate: loan.nextDueDate, amountPaise, interestPaise, principalPaise: amountPaise - interestPaise };
  return { ...loan, outstandingPaise: loan.outstandingPaise - payment.principalPaise,
    nextDueDate: nextRecurringDate(loan.nextDueDate, 'MONTHLY'), payments: [...loan.payments, payment] };
}

export function undoLoanInstallment(loan: LoanRecord): LoanRecord {
  const last = loan.payments.at(-1);
  if (!last) throw new Error('There is no installment to undo.');
  const outstandingPaise = loan.outstandingPaise + last.principalPaise;
  if (outstandingPaise > loan.principalPaise) throw new Error('Check the updated loan balance before undoing.');
  return { ...loan, outstandingPaise, nextDueDate: last.dueDate, payments: loan.payments.slice(0, -1) };
}

export function validateLoanBackup(raw: unknown, userId: string): LoanRecord[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error('Invalid loan backup.');
  const ids = new Set<string>();
  return raw.map(value => {
    if (!value || typeof value !== 'object') throw new Error('Invalid loan backup.');
    const loan = value as LoanRecord;
    if (typeof loan.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(loan.id) || ids.has(loan.id) ||
        !Array.isArray(loan.payments) || loan.payments.length > MAX_LOAN_MONTHS) throw new Error('Invalid or duplicate loan in backup.');
    ids.add(loan.id);
    const paymentIds = new Set<string>();
    const payments = loan.payments.map(p => {
      if (!p || typeof p.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(p.id) || paymentIds.has(p.id) ||
          !isLoanDate(p.date) || !isLoanDate(p.dueDate) ||
          ![p.amountPaise, p.interestPaise, p.principalPaise].every(n => Number.isSafeInteger(n) && n >= 0) ||
          p.principalPaise <= 0 || p.amountPaise !== p.interestPaise + p.principalPaise) throw new Error('Invalid loan payment in backup.');
      paymentIds.add(p.id);
      return { id: p.id, date: p.date, dueDate: p.dueDate, amountPaise: p.amountPaise, interestPaise: p.interestPaise, principalPaise: p.principalPaise };
    });
    return { ...validateLoanDetails(loan), id: loan.id, userId, payments,
      createdAt: typeof loan.createdAt === 'string' ? loan.createdAt : new Date().toISOString() };
  });
}
