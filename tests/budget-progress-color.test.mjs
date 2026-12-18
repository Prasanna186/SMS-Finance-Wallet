import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetProgressColor } from '../shared/budgetProgressColor.ts';

test('budget progress colors follow the spending thresholds', () => {
  const green = 'rgb(22, 163, 74)';
  const yellow = 'rgb(234, 179, 8)';
  const red = 'rgb(220, 38, 38)';
  for (const value of [0, 10, 25]) assert.equal(budgetProgressColor(value), green);
  for (const value of [37.5, 50, 62.5]) assert.equal(budgetProgressColor(value), yellow);
  for (const value of [75, 100, 125]) assert.equal(budgetProgressColor(value), red);
  assert.equal(budgetProgressColor(31.25), 'rgb(128, 171, 41)');
  assert.equal(budgetProgressColor(68.75), 'rgb(227, 109, 23)');
});
