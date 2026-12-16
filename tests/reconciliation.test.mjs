import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStatementBalance, reconciliationDifference } from '../shared/reconciliation.ts';

test('statement balances preserve paise and signed balances', () => {
  assert.equal(parseStatementBalance(' 123.45 '), 12345);
  assert.equal(parseStatementBalance('-12.5'), -1250);
  assert.equal(parseStatementBalance('0'), 0);
  for (const input of ['', '.', '1.234', '1e3', '1,000', 'Infinity', '999999999999999999']) {
    assert.equal(parseStatementBalance(input), null);
  }
});

test('adjustments use signed ledger balances and reject unsafe arithmetic', () => {
  assert.equal(reconciliationDifference(10000, 9500), -500);
  assert.equal(reconciliationDifference(-10000, -9000), 1000);
  assert.equal(reconciliationDifference(500, 500), 0);
  assert.equal(reconciliationDifference(Number.MAX_SAFE_INTEGER, -1), null);
  assert.equal(reconciliationDifference(NaN, 0), null);
});
