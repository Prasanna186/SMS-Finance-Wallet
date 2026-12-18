import { test } from 'node:test';
import assert from 'node:assert/strict';
import { goalContributionDetails } from '../shared/savings.ts';

test('funding details preserve date, time and payment method', () => {
  assert.deepEqual(goalContributionDetails({ date: '2026-12-17', time: '14:05', paymentMethod: 'UPI' }, '2026-12-18'),
    { date: '2026-12-17', time: '14:05', paymentMethod: 'UPI' });
  assert.deepEqual(goalContributionDetails({}, '2026-12-18'), { date: '2026-12-18' });
  assert.throws(() => goalContributionDetails({ date: '2026-02-30' }, '2026-12-18'));
  assert.throws(() => goalContributionDetails({ date: '2026-12-19' }, '2026-12-18'));
  assert.throws(() => goalContributionDetails({ time: '25:00' }, '2026-12-18'));
  assert.throws(() => goalContributionDetails({ paymentMethod: 'invalid' }, '2026-12-18'));
});
