import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isTransactionTime, validTransactionTime } from '../shared/transactionTime.ts';

test('transaction times accept valid 24-hour values and optional blanks', () => {
  for (const value of ['00:00', '12:00', '23:59']) assert.equal(validTransactionTime(value), value);
  for (const value of ['', null, undefined]) assert.equal(validTransactionTime(value), undefined);
});

test('transaction times reject invalid values', () => {
  for (const value of ['24:00', '12:60', '1:05', '12:30 PM', 123]) {
    assert.equal(isTransactionTime(value), false);
    assert.throws(() => validTransactionTime(value));
  }
});
