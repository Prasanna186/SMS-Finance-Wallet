import test from 'node:test';
import assert from 'node:assert/strict';
import { cardUtilization, parseCardBalanceInput } from '../shared/cardUtilization.ts';

test('utilization handles debt, credits and over-limit balances', () => {
  assert.deepEqual(cardUtilization(-30000, 100000), {
    outstanding: 30000, credit: 0, limit: 100000, available: 70000, percent: 30, level: 'moderate',
  });
  assert.equal(cardUtilization(5000, 100000).available, 105000);
  assert.equal(cardUtilization(5000, 100000).percent, 0);
  assert.equal(cardUtilization(-120000, 100000).available, 0);
  assert.equal(cardUtilization(-120000, 100000).level, 'over');
  assert.equal(cardUtilization(-60000, 100000).level, 'high');
});

test('manual card balances retain paise and reject invalid amounts', () => {
  assert.equal(parseCardBalanceInput('1234.56', 'outstanding'), -123456);
  assert.equal(parseCardBalanceInput('12.5', 'credit'), 1250);
  assert.equal(parseCardBalanceInput('0', 'outstanding'), 0);
  for (const value of ['', '-5', '1.234', '1e5', 'Infinity']) {
    assert.equal(parseCardBalanceInput(value, 'outstanding'), null);
  }
  const updated = cardUtilization(parseCardBalanceInput('25000', 'outstanding'), 10000000);
  assert.equal(updated.available, 7500000);
  assert.equal(updated.percent, 25);
});

test('missing or zero limits do not imply zero utilization', () => {
  for (const limit of [undefined, 0, -1, NaN]) {
    const result = cardUtilization(-500, limit);
    assert.equal(result.outstanding, 500);
    assert.equal(result.available, null);
    assert.equal(result.percent, null);
    assert.equal(result.level, 'unknown');
  }
});
