import test from 'node:test';
import assert from 'node:assert/strict';
import { isProfilePhoto, MAX_PROFILE_PHOTO_LENGTH } from '../shared/profilePhoto.ts';

test('profile photo accepts bounded JPEG data URLs only', () => {
  assert.equal(isProfilePhoto('data:image/jpeg;base64,YWJj'), true);
  for (const value of [null, '', 'https://example.com/photo.jpg', 'data:image/svg+xml;base64,YWJj',
    'data:image/jpeg;base64,<script>', 'data:image/jpeg;base64,' + 'A'.repeat(MAX_PROFILE_PHOTO_LENGTH)]) {
    assert.equal(isProfilePhoto(value), false);
  }
});
