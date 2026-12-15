import test from 'node:test';
import assert from 'node:assert/strict';
import {swipeAction,pullDistance} from '../src/lib/gestures.ts';

test('horizontal swipes require a deliberate movement and cancel refresh', () => {
  assert.equal(swipeAction(-77),null);
  assert.equal(swipeAction(77),null);
  assert.equal(swipeAction(-78),'recycle');
  assert.equal(swipeAction(78),'edit');
  assert.equal(pullDistance(-120,96),null);
  assert.equal(pullDistance(1,-2),null);
  assert.equal(pullDistance(12,96),96);
});
