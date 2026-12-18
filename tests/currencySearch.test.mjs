import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOREIGN_CURRENCIES, searchForeignCurrencies } from '../shared/foreignCurrency.ts';

test('currency search matches codes and names without case sensitivity', () => {
  assert.deepEqual(searchForeignCurrencies('  gbp '), ['GBP']);
  assert.deepEqual(searchForeignCurrencies('singapore dollar'), ['SGD']);
  assert.deepEqual(searchForeignCurrencies('dollar'), ['USD', 'SGD', 'AUD', 'CAD']);
  assert.deepEqual(searchForeignCurrencies(''), [...FOREIGN_CURRENCIES]);
  assert.deepEqual(searchForeignCurrencies('xyz'), []);
});
