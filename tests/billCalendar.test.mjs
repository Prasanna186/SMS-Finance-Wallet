import test from 'node:test';
import assert from 'node:assert/strict';
import { billCalendarEvents, calendarMonthDays, shiftCalendarMonth } from '../shared/billCalendar.ts';

const recurring = (overrides = {}) => ({
  id: 'r1', name: 'Internet', accountId: 'a1', amountPaise: 10000,
  frequency: 'MONTHLY', nextDueDate: '2028-01-31', active: true, ...overrides,
});

test('calendar handles leap months, year boundaries and Monday alignment', () => {
  assert.equal(shiftCalendarMonth('2026-12', 1), '2027-01');
  assert.equal(shiftCalendarMonth('2027-01', -1), '2026-12');
  const days = calendarMonthDays('2028-02');
  assert.equal(days[0], null);
  assert.equal(days.filter(Boolean).length, 29);
  assert.equal(days.length % 7, 0);
  assert.throws(() => calendarMonthDays('2026-13'));
});

test('projects active schedules with month-end clamping and no invented past payments', () => {
  const r = recurring();
  assert.equal(billCalendarEvents('2028-02', '2028-01-01', [r], [])[0].date, '2028-02-29');
  assert.equal(billCalendarEvents('2028-03', '2028-01-01', [r], [])[0].date, '2028-03-29');
  const overdue = recurring({ nextDueDate: '2026-12-05' });
  const events = billCalendarEvents('2026-12', '2026-12-15', [overdue, recurring({ id: 'paused', active: false })], []);
  assert.deepEqual(events.map(e => [e.date, e.overdue]), [['2026-12-05', true]]);
  const daily = recurring({ frequency: 'DAILY', nextDueDate: '2026-12-01' });
  assert.deepEqual(billCalendarEvents('2026-12', '2026-12-29', [daily], []).map(e => e.date),
    ['2026-12-01', '2026-12-29', '2026-12-30', '2026-12-31']);
});

test('card dates exclude archived cards and avoid inventing a payment amount', () => {
  const card = { id: 'c1', name: 'Card', type: 'CREDIT_CARD', dueDay: 20, emiDay: 22, emiAmountPaise: 5000 };
  const events = billCalendarEvents('2026-12', '2026-12-15', [], [card, { ...card, id: 'c2', archived: true }]);
  assert.equal(events.length, 2);
  assert.equal(events[0].kind, 'CARD_DUE');
  assert.equal(events[0].amountPaise, undefined);
  assert.equal(events[1].amountPaise, 5000);
  assert.equal(billCalendarEvents('2026-11', '2026-12-15', [], [card]).length, 0);
});

test('loan installments stop at payoff and clamp month-end dates', () => {
  const loan = { id: 'l1', name: 'Home loan', nextDueDate: '2028-01-31', outstandingPaise: 25000,
    annualRatePct: 0, emiPaise: 10000 };
  const events = month => billCalendarEvents(month, '2028-01-15', [], [], [loan]);
  assert.deepEqual(events('2028-01').map(e => [e.date, e.kind, e.amountPaise, e.projected]),
    [['2028-01-31', 'LOAN_EMI', 10000, false]]);
  assert.equal(events('2028-02')[0].date, '2028-02-29');
  assert.deepEqual(events('2028-03').map(e => [e.date, e.amountPaise]), [['2028-03-29', 5000]]);
  assert.equal(events('2028-04').length, 0);
  assert.equal(billCalendarEvents('2028-01', '2028-02-01', [], [], [loan])[0].overdue, true);
  assert.equal(billCalendarEvents('2028-01', '2028-01-15', [], [], [{ ...loan, outstandingPaise: 0 }]).length, 0);
  assert.equal(billCalendarEvents('2028-02', '2028-01-15', [], [], [{ ...loan, annualRatePct: 100, emiPaise: 1 }]).length, 0);
});
