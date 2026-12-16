import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultWalletExtras, mergeWalletExtras, sanitizeWalletExtras, sharedBalance, validSharedExpense } from '../shared/walletExtras.ts';
import { foreignToPaise } from '../shared/foreignCurrency.ts';
import { reviewStatement } from '../shared/statementReview.ts';

const expense = { id: 'e1', person: 'Sam', description: 'Lunch', date: '2026-12-16',
  totalPaise: 10000, yourSharePaise: 4000, paidBy: 'you', settled: false };
test('shared expenses validate, calculate debts and merge without overwriting existing entries', () => {
  assert.equal(validSharedExpense(expense), true);
  assert.equal(validSharedExpense({ ...expense, yourSharePaise: 10001 }), false);
  assert.equal(validSharedExpense({ ...expense, date: '2026-02-31' }), false);
  assert.equal(sharedBalance(expense), 6000);
  assert.equal(sharedBalance({ ...expense, paidBy: 'person' }), -4000);
  assert.equal(sharedBalance({ ...expense, settled: true }), 0);
  const a = { ...defaultWalletExtras(), sharedExpenses: [expense] };
  const b = { ...defaultWalletExtras(), sharedExpenses: [{ ...expense, description: 'Changed' }, { ...expense, id: 'e2' }] };
  b.notificationTypes.bank = false;
  const merged = mergeWalletExtras(a, b, false);
  assert.equal(merged.sharedExpenses.length, 2);
  assert.equal(merged.sharedExpenses[0].description, 'Lunch');
  assert.equal(merged.notificationTypes.bank, true);
  assert.equal(mergeWalletExtras(a, b, true).notificationTypes.bank, false);
  assert.equal(sanitizeWalletExtras({ version: 1, sharedExpenses: [expense, expense, {}] }).sharedExpenses.length, 1);
});
test('foreign conversion rounds once to paise and rejects invalid inputs', () => {
  assert.equal(foreignToPaise('10.25', '83.123456'), 85202);
  assert.equal(foreignToPaise('0.01', '0.5'), 1);
  assert.equal(foreignToPaise('10', '0'), null);
  assert.equal(foreignToPaise('-1', '83'), null);
  assert.equal(foreignToPaise('1.001', '83'), null);
});
test('statement matching is account scoped, one-to-one and leaves ambiguity for review', () => {
  const row = { date: '2026-12-16', type: 'EXPENSE', amountPaise: 1000, merchant: 'Cafe', isPotentialDuplicate: false };
  const tx = { id: 't1', accountId: 'a', date: row.date, type: row.type, amountPaise: 1000, merchant: 'Cafe' };
  const result = reviewStatement([row, row, { ...row, merchant: 'Shop', amountPaise: 2000 }],
    [tx, { ...tx, id: 't2', accountId: 'b' }], 'a');
  assert.deepEqual(result.map(r => r.status), ['matched', 'possible', 'unmatched']);
  assert.equal(reviewStatement([{ ...row, referenceNumber: 'R1' }], [{ ...tx, referenceNumber: 'R2' }], 'a')[0].status, 'possible');
});

