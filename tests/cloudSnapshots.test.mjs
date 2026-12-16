import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudSnapshotSlot, sameUtcDay } from '../shared/cloudSnapshots.ts';

test('snapshots rotate across three slots on UTC days', () => {
  const day = 86400000;
  assert.equal(cloudSnapshotSlot(0), 'slot0');
  assert.equal(cloudSnapshotSlot(day), 'slot1');
  assert.equal(cloudSnapshotSlot(2 * day), 'slot2');
  assert.equal(cloudSnapshotSlot(3 * day), 'slot0');
  assert.equal(sameUtcDay(day, 2 * day - 1), true);
  assert.equal(sameUtcDay(day, 2 * day), false);
});
