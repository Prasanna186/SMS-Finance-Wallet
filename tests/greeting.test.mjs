import test from 'node:test';
import assert from 'node:assert/strict';
import { greetingForTime, greetingName } from '../shared/greeting.ts';

test('greetings follow the selected timezone at each boundary', () => {
  const greeting = time => greetingForTime(new Date(`2026-12-16T${time}:00Z`), 'UTC');
  assert.equal(greeting('04:59'), 'Good night');
  assert.equal(greeting('05:00'), 'Good morning');
  assert.equal(greeting('11:59'), 'Good morning');
  assert.equal(greeting('12:00'), 'Good afternoon');
  assert.equal(greeting('17:00'), 'Good evening');
  assert.equal(greeting('21:00'), 'Good night');
  assert.equal(greetingForTime(new Date('2026-12-16T00:00:00Z'), 'Asia/Kolkata'), 'Good morning');
});

test('uses a first name and handles missing names and invalid timezones', () => {
  assert.equal(greetingName('  Prasanna   Kumar '), 'Prasanna');
  assert.equal(greetingName('  '), 'there');
  assert.match(greetingForTime(new Date('2026-12-16T00:00:00Z'), 'invalid/timezone'), /^Good (morning|afternoon|evening|night)$/);
});
