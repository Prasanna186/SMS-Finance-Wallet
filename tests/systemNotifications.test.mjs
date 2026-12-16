import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationRoute } from '../shared/systemNotifications.ts';

const now = Date.parse('2026-12-16T12:00:00Z');
const alert = { userId: 'alice', category: 'PAYMENT', read: false, createdAt: '2026-12-16T11:00:00Z' };
test('routes only recent unread alerts belonging to the signed-in owner', () => {
  assert.equal(notificationRoute(alert, 'alice', now), 'recurring');
  assert.equal(notificationRoute({ ...alert, category: 'SAVINGS' }, 'alice', now), 'goals');
  assert.equal(notificationRoute({ ...alert, category: 'INTELLIGENCE' }, 'alice', now), 'analytics');
  for (const change of [{ userId: 'bob' }, { read: true }, { createdAt: 'invalid' },
    { createdAt: '2026-12-15T12:00:00Z' }, { createdAt: '2026-12-17T12:00:00Z' }, { category: 'BUDGET' }]) {
    assert.equal(notificationRoute({ ...alert, ...change }, 'alice', now), undefined);
  }
});
