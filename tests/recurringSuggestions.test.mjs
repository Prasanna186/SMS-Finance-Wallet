import test from 'node:test';
import assert from 'node:assert/strict';
import { recurringSuggestions } from '../shared/recurringSuggestions.ts';

const payment = (date, extra = {}) => ({ id: date, userId: 'u', accountId: 'a', categoryId: 'c', type: 'EXPENSE',
  source: 'MANUAL', merchant: 'Stream Plus', description: '', amountPaise: 49900, date, createdAt: date, ...extra });
const monthly = [payment('2026-01-31'), payment('2026-02-28'), payment('2026-03-31')];

test('suggests monthly expenses and estimates the next date', () => {
  const [suggestion] = recurringSuggestions(monthly, [], '2026-04-02');
  assert.equal(suggestion.frequency, 'MONTHLY');
  assert.equal(suggestion.nextDueDate, '2026-04-30');
  assert.equal(suggestion.amountPaise, 49900);
});

test('excludes existing schedules, stale patterns and non-expenses', () => {
  const schedule = { name: 'stream-plus', merchant: 'Stream Plus', accountId: 'a', active: false };
  assert.deepEqual(recurringSuggestions(monthly, [schedule], '2026-04-02'), []);
  assert.deepEqual(recurringSuggestions(monthly, [], '2026-06-01'), []);
  assert.deepEqual(recurringSuggestions(monthly.map(t => ({ ...t, type: 'TRANSFER' })), [], '2026-04-02'), []);
  assert.deepEqual(recurringSuggestions(monthly.map(t => ({ ...t, splits: [{}] })), [], '2026-04-02'), []);
});

test('requires distinct dates, consistent amounts and matching accounts', () => {
  assert.deepEqual(recurringSuggestions([monthly[0], monthly[0], monthly[1]], [], '2026-03-01'), []);
  assert.deepEqual(recurringSuggestions(monthly.map((t, i) => ({ ...t, amountPaise: i === 2 ? 90000 : t.amountPaise })), [], '2026-04-02'), []);
  assert.deepEqual(recurringSuggestions(monthly.map((t, i) => ({ ...t, accountId: String(i) })), [], '2026-04-02'), []);
  const [weekly] = recurringSuggestions(['2026-03-01', '2026-03-08', '2026-03-15'].map(d => payment(d)), [], '2026-03-16');
  assert.equal(weekly.frequency, 'WEEKLY');
  assert.equal(weekly.nextDueDate, '2026-03-22');
});
