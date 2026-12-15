import test from 'node:test';
import assert from 'node:assert/strict';
import { walletDate, resolveTimeRange, buildDashboard } from '../shared/financeEngine.ts';

test('Indian midnight starts a new month before UTC midnight', () => {
  assert.equal(walletDate(new Date('2026-12-31T18:29:59Z')), '2026-12-31');
  assert.equal(walletDate(new Date('2026-12-31T18:30:00Z')), '2027-01-01');
  assert.equal(resolveTimeRange('month').startDate, walletDate().slice(0, 8) + '01');
});

test('custom comparison uses the preceding equal number of days', () => {
  const range = resolveTimeRange('custom', '2024-03-01', '2024-03-03');
  assert.equal(range.prevStartDate, '2024-02-27');
  assert.equal(range.prevEndDate, '2024-02-29');
});

test('budget ignores stale limits and spending outside this month', () => {
  const db = {
    users: [], accounts: [], categories: [], ledgerEntries: [], goals: [], recurringPayments: [],
    scenarios: [], importBatches: [], notifications: [],
    transactions: ['2020-01-01', walletDate()].map(date => ({
      userId: 'u', date, type: 'EXPENSE', amountPaise: 12500, createdAt: date, description: 'Test'
    })),
    budgets: [{ userId: 'u', monthKey: '2020-01', totalLimitPaise: 10000, categoryLimits: [] }],
  };
  assert.equal(buildDashboard(db, 'u', 'month').budgetUtilization.totalLimitPaise, 0);
  db.budgets[0].monthKey = walletDate().slice(0, 7);
  const { budgetUtilization } = buildDashboard(db, 'u', 'last_month');
  assert.equal(budgetUtilization.totalSpentPaise, 12500);
  assert.equal(budgetUtilization.utilizationPct, 125);
});
