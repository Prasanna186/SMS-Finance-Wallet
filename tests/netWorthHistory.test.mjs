import test from 'node:test';
import assert from 'node:assert/strict';
import { netWorthHistory } from '../shared/netWorthHistory.ts';

const account = (id, type, openingBalancePaise, extra = {}) => ({
  id, type, openingBalancePaise, includeInTotals: true, archived: false,
  createdAt: '2026-01-01T00:00:00Z', ...extra,
});
const tx = (type, date, amountPaise, accountId, toAccountId) => ({
  type, date, amountPaise, accountId, toAccountId,
});

test('reconstructs assets and card debt across transfers, spending and payments', () => {
  const accounts = [account('bank', 'BANK', 100000), account('card', 'CREDIT_CARD', -20000),
    account('excluded', 'BANK', 999999, { includeInTotals: false }),
    account('archived', 'BANK', 999999, { archived: true })];
  const transactions = [
    tx('INCOME', '2026-01-10', 50000, 'bank'),
    tx('EXPENSE', '2026-02-02', 10000, 'card'),
    tx('CREDIT_CARD_PAYMENT', '2026-02-12', 15000, 'bank', 'card'),
    tx('EXPENSE', '2026-03-20', 50000, 'bank'),
  ];
  const points = netWorthHistory(accounts, transactions, '2026-03-15', 3);
  assert.deepEqual(points.map(p => [p.assetsPaise, p.cardDebtPaise, p.netWorthPaise]),
    [[150000, 20000, 130000], [135000, 15000, 120000], [135000, 15000, 120000]]);
  assert.equal(points[2].asOf, '2026-03-15');
});

test('uses earliest activity for imported accounts and omits months before tracked data', () => {
  const accounts = [account('bank', 'BANK', 10000, { createdAt: '2026-03-01T00:00:00Z' })];
  const points = netWorthHistory(accounts, [tx('EXPENSE', '2026-02-10', 2000, 'bank')], '2026-03-15', 6);
  assert.deepEqual(points.map(p => [p.month, p.netWorthPaise]), [['2026-02', 8000], ['2026-03', 8000]]);
  assert.deepEqual(netWorthHistory([], [], '2026-03-15', 6), []);
  assert.throws(() => netWorthHistory(accounts, [], '2026-02-30', 6));
});
