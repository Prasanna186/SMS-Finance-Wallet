import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validDateOfBirth } from '../shared/profileDetails.ts';

test('validates optional birth dates as real dates no later than today', () => {
  const valid = value => validDateOfBirth(value, '2026-12-17');
  for (const value of ['', '1995-06-15', '2000-02-29', '2026-12-17']) assert.equal(valid(value), true);
  for (const value of ['1995-02-29', '2026-12-18', '1899-12-31', '2000-13-01', '15/06/1995']) assert.equal(valid(value), false);
});
