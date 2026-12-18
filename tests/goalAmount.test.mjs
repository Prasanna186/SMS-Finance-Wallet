import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatGoalAmountInput, parseGoalAmount } from '../shared/goalAmount.ts';

test('goal amounts use Indian grouping and preserve decimals', () => {
  assert.equal(formatGoalAmountInput('12345678.50'), '1,23,45,678.50');
  assert.equal(formatGoalAmountInput('₹1,23,456.'), '1,23,456.');
  assert.equal(parseGoalAmount('1,23,456.50'), 123456.5);
  assert.equal(formatGoalAmountInput('12.345'), null);
  assert.equal(parseGoalAmount(''), 0);
});
