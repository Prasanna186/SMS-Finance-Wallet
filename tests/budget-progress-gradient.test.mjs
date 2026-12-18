import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetProgressClip, budgetProgressGradient, budgetRiskLevel } from '../shared/budgetProgressGradient.ts';

test('budget gradient uses fixed spending stops and reveals only the filled portion', () => {
  assert.equal(budgetProgressGradient, 'linear-gradient(to right, #16a34a 0%, #16a34a 25%, #eab308 37.5%, #eab308 62.5%, #dc2626 75%, #dc2626 100%)');
  assert.equal(budgetProgressClip(31.25), 'inset(0 68.75% 0 0 round 999px)');
  assert.equal(budgetProgressClip(75), 'inset(0 25% 0 0 round 999px)');
  assert.equal(budgetProgressClip(120), 'inset(0 0% 0 0 round 999px)');
  assert.equal(budgetProgressClip(-1), 'inset(0 100% 0 0 round 999px)');
});

test('budget risk follows the green, yellow and red gradient ranges', () => {
  for (const percent of [0, 25]) assert.equal(budgetRiskLevel(percent), 'safe');
  for (const percent of [26, 37.5, 62.5]) assert.equal(budgetRiskLevel(percent), 'moderate');
  for (const percent of [63, 75, 100, 120]) assert.equal(budgetRiskLevel(percent), 'high');
});
