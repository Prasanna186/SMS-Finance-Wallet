import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Motorbike, Bike, Smartphone, House } from 'lucide-react';
import { suggestGoalVisual, goalVisualFor } from '../src/lib/goalVisuals.ts';

test('goal names suggest relevant icons and respect selected categories', () => {
  assert.equal(suggestGoalVisual('Buy a bike')?.Icon, Motorbike);
  assert.equal(suggestGoalVisual('New bicycle')?.Icon, Bike);
  assert.equal(goalVisualFor('iPhone upgrade', 'LAPTOP').Icon, Smartphone);
  assert.equal(goalVisualFor('Bike fund', 'GENERAL', true).Icon, Motorbike);
  assert.equal(goalVisualFor('Home fund', 'HOME').Icon, House);
  assert.equal(suggestGoalVisual('Something special'), undefined);
});
