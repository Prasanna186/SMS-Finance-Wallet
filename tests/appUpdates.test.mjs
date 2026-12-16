import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAvailableUpdate, releaseDownloadUrl, versionCodeFor } from '../shared/appUpdates.ts';
import version from '../release-version.json' with { type: 'json' };

test('release versions are bounded and increase consistently', () => {
  assert.equal(versionCodeFor(version.versionName), version.versionCode);
  assert.equal(versionCodeFor('1.2.3'), 10203);
  for (const invalid of ['01.0.0', '1.100.0', '1.0.0-beta', '../1.0.0', '0.0.0']) {
    assert.equal(versionCodeFor(invalid), null);
    assert.equal(releaseDownloadUrl(invalid), null);
  }
});

test('only accepts the expected public release APK', () => {
  const url = releaseDownloadUrl('1.1.0');
  const release = { tag_name: 'v1.1.0', body: 'Changes', assets: [
    { name: 'sms-finance-wallet.apk', browser_download_url: url },
  ] };
  assert.equal(parseAvailableUpdate(release, 10000)?.downloadUrl, url);
  assert.equal(parseAvailableUpdate(release, 10100), null);
  assert.throws(() => parseAvailableUpdate({ ...release, draft: true }, 10000));
  assert.throws(() => parseAvailableUpdate({ ...release, assets: [{ name: 'sms-finance-wallet.apk', browser_download_url: 'https://evil.example/app.apk' }] }, 10000));
});
