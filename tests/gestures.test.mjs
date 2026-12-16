import test from 'node:test';
import assert from 'node:assert/strict';
import {swipeAction,pullDistance,cardGesture,isCardDoubleTap} from '../src/lib/gestures.ts';

test('horizontal swipes require a deliberate movement and cancel refresh', () => {
  assert.equal(swipeAction(-77),null);
  assert.equal(swipeAction(77),null);
  assert.equal(swipeAction(-78),'recycle');
  assert.equal(swipeAction(78),'edit');
  assert.equal(pullDistance(-120,96),null);
  assert.equal(pullDistance(1,-2),null);
  assert.equal(pullDistance(12,96),96);
});

test('card gestures distinguish horizontal swipes, taps and scrolling', () => {
  assert.equal(cardGesture(70, 10), 'swipe');
  assert.equal(cardGesture(-70, 10), 'swipe');
  assert.equal(cardGesture(60, 70), 'other');
  assert.equal(cardGesture(2, 4), 'tap');
  assert.equal(cardGesture(25, 0), 'other');
});

test('card double taps require nearby consecutive taps', () => {
  const first = {time: 1000, x: 10, y: 10};
  assert.equal(isCardDoubleTap(null, first), false);
  assert.equal(isCardDoubleTap(first, {time: 1300, x: 15, y: 12}), true);
  assert.equal(isCardDoubleTap(first, {time: 1500, x: 15, y: 12}), false);
  assert.equal(isCardDoubleTap(first, {time: 1200, x: 80, y: 12}), false);
});
