import test from 'node:test';
import assert from 'node:assert/strict';
import { loanInstallmentsThrough } from '../shared/loans.ts';
import { projectRecurringPaymentsOntoForecast } from '../shared/cashFlowProjection.ts';

const loan = { id: 'l1', name: 'Home loan', outstandingPaise: 25000, annualRatePct: 0,
  emiPaise: 10000, nextDueDate: '2026-12-31' };
const base = { currentLiquidBalancePaise: 100000, expectedRemainingIncomePaise: 0,
  expectedDiscretionaryPaise: 0, series: [{ date: '2026-12-15' }] };

test('loan projections respect final payment, month clamping and paid-off loans', () => {
  const events = loanInstallmentsThrough([loan, { ...loan, id: 'paid', outstandingPaise: 0 }], '2027-03-31', '2026-12-15');
  assert.deepEqual(events.map(e => [e.dueDate, e.amountPaise]),
    [['2026-12-31', 10000], ['2027-01-31', 10000], ['2027-02-28', 5000]]);
});

test('forecast includes overdue loans today and keeps recurring totals separate', () => {
  const overdue = { ...loan, nextDueDate: '2026-10-31' };
  const recurring = [{ id: 'r1', name: 'Internet', active: true, isEssential: true,
    nextDueDate: '2026-12-20', frequency: 'MONTHLY', amountPaise: 2000 }];
  const result = projectRecurringPaymentsOntoForecast(base, recurring, { horizon: '90D', loans: [overdue] });
  assert.equal(result.totalProjectedLoanPaise, 25000);
  assert.equal(result.upcomingEvents.find(e => e.kind === 'LOAN').overdue, true);
  assert.equal(result.upcomingEvents.find(e => e.kind === 'LOAN').date, '2026-12-15');
  assert.equal(result.projectedEndPaise, 100000 - 25000 - result.totalProjectedRecurringPaise);
  assert.equal(result.projectedRecurringCount, result.upcomingEvents.filter(e => !e.kind).length);
  const without = projectRecurringPaymentsOntoForecast(base, recurring, { horizon: '90D', filterMode: 'NONE' });
  assert.equal(without.totalProjectedLoanPaise, 0);
  assert.equal(without.projectedEndPaise, 100000);
});
