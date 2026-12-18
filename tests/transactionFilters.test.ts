import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AccountRecord, TransactionRecord } from '../shared/types';
import { emptyTransactionFilters, matchesTransactionFilters } from '../src/lib/transactionFilters';

const accounts = [
  { id: 'bank', type: 'BANK' },
  { id: 'card', type: 'CREDIT_CARD' },
] as AccountRecord[];
const expense = {
  type: 'EXPENSE', accountId: 'card', amountPaise: 12000,
  categoryId: 'food', paymentMethod: 'Credit Card',
} as TransactionRecord;

test('combines type, account, category and payment filters', () => {
  const filters = { ...emptyTransactionFilters(), types: ['expense'] as const,
    accountIds: ['card'], categoryIds: ['food'], methods: ['card'] as const, cardIds: ['card'] };
  assert.equal(matchesTransactionFilters(expense, {
    ...filters, types: [...filters.types], methods: [...filters.methods],
  }, accounts), true);
  assert.equal(matchesTransactionFilters(expense, {
    ...emptyTransactionFilters(), methods: ['card'], cardIds: ['other'],
  }, accounts), false);
});

test('matches split categories and either side of a transfer', () => {
  assert.equal(matchesTransactionFilters({ ...expense, categoryId: undefined,
    splits: [{ id: 'split', categoryId: 'groceries', amountPaise: 12000 }] },
  { ...emptyTransactionFilters(), categoryIds: ['groceries'] }, accounts), true);
  assert.equal(matchesTransactionFilters({ ...expense, type: 'TRANSFER', accountId: 'bank', toAccountId: 'card' },
    { ...emptyTransactionFilters(), types: ['transfer'], accountIds: ['card'] }, accounts), true);
});

test('matches UPI and cash as alternative payment methods', () => {
  const filters = { ...emptyTransactionFilters(), methods: ['upi', 'cash'] as const };
  assert.equal(matchesTransactionFilters({ ...expense, paymentMethod: 'UPI AutoPay' },
    { ...filters, methods: [...filters.methods] }, accounts), true);
  assert.equal(matchesTransactionFilters({ ...expense, accountId: 'bank', paymentMethod: 'Cash' },
    { ...filters, methods: [...filters.methods] }, accounts), true);
  assert.equal(matchesTransactionFilters(expense, { ...filters, methods: [...filters.methods] }, accounts), false);
});
