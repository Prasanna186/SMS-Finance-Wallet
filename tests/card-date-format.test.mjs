import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCardBillingDate } from '../shared/cardDateFormat.ts';

test('billing dates use ordinal days and full month names', () => {
  for (const [date, expected] of [
    ['2026-12-14', '14th December'], ['2027-04-15', '15th April'], ['2027-01-01', '1st January'],
    ['2027-02-02', '2nd February'], ['2027-03-03', '3rd March'], ['2027-05-11', '11th May'],
    ['2027-06-12', '12th June'], ['2027-07-13', '13th July'], ['2027-08-21', '21st August'],
  ]) assert.equal(formatCardBillingDate(date), expected);
});
