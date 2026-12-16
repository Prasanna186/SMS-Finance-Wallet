import test from 'node:test';
import assert from 'node:assert/strict';
import { merchantInsights } from '../shared/merchantInsights.ts';

const tx = (id, merchant, amountPaise, extra = {}) => ({ id, merchant, amountPaise, userId: 'alice',
  type: 'EXPENSE', date: '2026-12-10', categoryId: 'food', ...extra });
const categories = [{ id: 'food', userId: 'alice', kind: 'EXPENSE', name: 'Food' },
  { id: 'travel', userId: 'alice', kind: 'EXPENSE', name: 'Travel' }];

test('groups merchants and calculates totals, averages, share and transaction links', () => {
  const rows = merchantInsights([tx('1', ' Cafe  One ', 10000), tx('2', 'cafe one', 20000),
    tx('3', 'Rail', 10000, { splits: [{ categoryId: 'travel', amountPaise: 8000 }, { categoryId: 'food', amountPaise: 2000 }] })],
  categories, 'alice', '2026-12-01', '2026-12-31');
  assert.equal(rows[0].totalPaise, 30000);
  assert.equal(rows[0].averagePaise, 15000);
  assert.equal(rows[0].sharePct, 75);
  assert.deepEqual(rows[0].transactionIds, ['1', '2']);
  assert.equal(rows[1].topCategory, 'Travel');
});

test('excludes other owners, transfers, refunds and dates outside the range', () => {
  const rows = merchantInsights([tx('1', '', 100), tx('2', 'Other', 100, { userId: 'bob' }),
    tx('3', 'Transfer', 100, { type: 'TRANSFER' }), tx('4', 'Refund', 100, { type: 'REFUND' }),
    tx('5', 'Old', 100, { date: '2026-11-30' }), tx('6', 'Future', 100, { date: '2027-01-01' })],
  categories, 'alice', '2026-12-01', '2026-12-31');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Unspecified merchant');
  assert.equal(rows[0].sharePct, 100);
});
