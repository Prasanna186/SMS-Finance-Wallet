import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPersonalization, sanitizePersonalization } from '../shared/personalization.ts';

test('personalization defaults keep every dashboard section visible', () => {
  const defaults = defaultPersonalization();
  assert.equal(defaults.accent, 'blue');
  assert.equal(defaults.density, 'comfortable');
  assert.ok(Object.values(defaults.sections).every(Boolean));
  defaults.sections.activity = false;
  assert.equal(defaultPersonalization().sections.activity, true);
});

test('valid choices survive and malformed settings fall back safely', () => {
  const selected = sanitizePersonalization({
    accent: 'purple', density: 'compact', sections: { budget: false, activity: 'false', unknown: false },
  });
  assert.equal(selected.accent, 'purple');
  assert.equal(selected.density, 'comfortable');
  assert.equal(selected.sections.budget, true);
  assert.equal(selected.sections.activity, true);
  assert.equal('unknown' in selected.sections, false);
  assert.deepEqual(sanitizePersonalization({ accent: 'invalid', density: 7, sections: null }), defaultPersonalization());
  assert.deepEqual(sanitizePersonalization(null), defaultPersonalization());
});
