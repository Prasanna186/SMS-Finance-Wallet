import test from 'node:test';
import assert from 'node:assert/strict';
import { cardUtilization } from '../shared/cardUtilization.ts';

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

test('missing or zero limits do not imply zero utilization', () => {
  for (const limit of [undefined, 0, -1, NaN]) {
    const result = cardUtilization(-500, limit);
    assert.equal(result.outstanding, 500);
    assert.equal(result.available, null);
    assert.equal(result.percent, null);
    assert.equal(result.level, 'unknown');
  }
});
