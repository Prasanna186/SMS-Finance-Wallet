import test from 'node:test';
import assert from 'node:assert/strict';
import { matchMerchantCategory, suggestCategoryForText } from '../shared/financeEngine.ts';

const categories = [
  { id: 'food', kind: 'EXPENSE', merchantKeywords: ['cafe', 'swiggy'] },
  { id: 'travel', kind: 'EXPENSE', merchantKeywords: ['airport cafe', 'uber'] },
  { id: 'income', kind: 'INCOME', merchantKeywords: ['uber'] },
];

test('specific merchant keywords win regardless of category order', () => {
  assert.equal(matchMerchantCategory(categories, 'Airport Cafe payment', 'EXPENSE'), 'travel');
  assert.equal(matchMerchantCategory([...categories].reverse(), 'Airport Cafe payment', 'EXPENSE'), 'travel');
});

test('matching is case insensitive and scoped to transaction kind', () => {
  assert.equal(matchMerchantCategory(categories, 'UBER INDIA', 'EXPENSE'), 'travel');
  assert.equal(matchMerchantCategory(categories, 'UBER INDIA', 'INCOME'), 'income');
  assert.equal(matchMerchantCategory(categories, 'Unknown', 'EXPENSE'), undefined);
  assert.equal(suggestCategoryForText(categories, 'Unknown', 'EXPENSE'), 'food');
});

test('empty keywords are ignored and equal matches are deterministic', () => {
  const tied = [
    { id: 'b', kind: 'EXPENSE', merchantKeywords: ['', ' cafe '] },
    { id: 'a', kind: 'EXPENSE', merchantKeywords: ['cafe'] },
  ];
  assert.equal(matchMerchantCategory(tied, 'Cafe', 'EXPENSE'), 'a');
  assert.equal(matchMerchantCategory(tied.reverse(), 'Cafe', 'EXPENSE'), 'a');
});
