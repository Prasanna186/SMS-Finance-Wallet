import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../server/security.ts';

test('limits each principal independently and resets at the window boundary', () => {
  let now = 0;
  const limit = createRateLimiter(2, 60000, 3, () => now);
  assert.equal(limit('alice').allowed, true);
  assert.equal(limit('alice').allowed, true);
  assert.deepEqual(limit('alice'), { allowed: false, retryAfter: 60 });
  assert.equal(limit('bob').allowed, true);
  now = 60000;
  assert.equal(limit('alice').allowed, true);
});

test('bounds storage and reclaims expired entries', () => {
  let now = 0;
  const limit = createRateLimiter(1, 1000, 2, () => now);
  limit('a');
  limit('b');
  assert.equal(limit('c').allowed, false);
  now = 1000;
  assert.equal(limit('c').allowed, true);
});
