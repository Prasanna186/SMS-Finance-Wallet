export const RELEASE_REPOSITORY = 'Prasanna186/SMS-Finance-Wallet';
export const RELEASE_APK = 'sms-finance-wallet.apk';

export function versionCodeFor(version: string): number | null {
  const match = /^(0|[1-9]\d{0,3})\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/.exec(version);
  if (!match) return null;
  const code = Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]);
  return code > 0 ? code : null;
}

export function releaseDownloadUrl(version: string): string | null {
  return versionCodeFor(version) === null ? null :
    `https://github.com/${RELEASE_REPOSITORY}/releases/download/v${version}/${RELEASE_APK}`;
}

export type AvailableUpdate = { version: string; notes: string; downloadUrl: string };

export function parseAvailableUpdate(value: unknown, currentCode: number): AvailableUpdate | null {
  if (!value || typeof value !== 'object') throw new Error('Invalid release information.');
  const release = value as Record<string, unknown>;
  const tag = typeof release.tag_name === 'string' ? release.tag_name : '';
  const version = tag.startsWith('v') ? tag.slice(1) : '';
  const code = versionCodeFor(version);
  const url = releaseDownloadUrl(version);
  if (code === null || !url || release.draft || release.prerelease) throw new Error('Unsupported release version.');
  if (code <= currentCode) return null;
  const assets = Array.isArray(release.assets) ? release.assets : [];
  if (!assets.some(asset => asset && asset.name === RELEASE_APK && asset.browser_download_url === url)) {
    throw new Error('The release does not contain the expected APK.');
  }
  return { version, notes: typeof release.body === 'string' ? release.body.slice(0, 4000) : '', downloadUrl: url };
}
