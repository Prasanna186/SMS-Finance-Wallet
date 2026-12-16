import test from 'node:test';
import assert from 'node:assert/strict';
import { findPossibleDuplicates } from '../shared/duplicateReview.ts';

const tx = (id, date, extra = {}) => ({
  id, date, accountId: 'bank', type: 'EXPENSE', amountPaise: 5000,
  merchant: 'Cafe North', description: 'Lunch', ...extra,
});

test('prioritizes matching references and never pairs different accounts, types or amounts', () => {
  const rows = [
    tx('a', '2026-12-01', { referenceNumber: 'ABC' }),
    tx('b', '2026-12-07', { referenceNumber: 'abc', merchant: 'Other' }),
    tx('c', '2026-12-01', { accountId: 'other', referenceNumber: 'ABC' }),
    tx('d', '2026-12-01', { type: 'INCOME', referenceNumber: 'ABC' }),
    tx('e', '2026-12-01', { amountPaise: 6000, referenceNumber: 'ABC' }),
    tx('f', '2026-12-01', { type: 'TRANSFER', referenceNumber: 'ABC' }),
  ];
  const pairs = findPossibleDuplicates(rows);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].reason, 'REFERENCE');
  assert.deepEqual([pairs[0].first.id, pairs[0].second.id], ['a', 'b']);
});

test('matches nearby normalized merchants only when references do not conflict', () => {
  const rows = [
    tx('a', '2026-12-01', { merchant: 'CAFE-NORTH', referenceNumber: 'one' }),
    tx('b', '2026-12-02', { merchant: 'Cafe North' }),
    tx('c', '2026-12-03', { referenceNumber: 'two' }),
    tx('d', '2026-12-10', { referenceNumber: 'three' }),
    tx('e', '2026-12-11', { referenceNumber: 'four' }),
    tx('bad', '2026-02-30'),
  ];
  const pairs = findPossibleDuplicates(rows);
  assert.equal(pairs.length, 1);
  assert.equal(pairs[0].reason, 'MERCHANT');
  assert.deepEqual([pairs[0].first.id, pairs[0].second.id], ['a', 'b']);
});

test('each transaction appears at most once and input order is preserved', () => {
  const rows = Array.from({ length: 5 }, (_, i) => tx('t' + i, '2026-12-01', { referenceNumber: 'same' }));
  const original = rows.map(r => r.id);
  const pairs = findPossibleDuplicates(rows);
  assert.equal(pairs.length, 2);
  assert.equal(new Set(pairs.flatMap(p => [p.first.id, p.second.id])).size, 4);
  assert.deepEqual(rows.map(r => r.id), original);
});
