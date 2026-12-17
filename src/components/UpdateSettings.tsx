import { useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Download, RefreshCw } from 'lucide-react';
import version from '../../release-version.json';
import { parseAvailableUpdate, RELEASE_REPOSITORY, type AvailableUpdate } from '../../shared/appUpdates';

const device = registerPlugin<{ openUpdate(options: { version: string }): Promise<void> }>('WalletDevice');

export function UpdateSettings() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);

  async function check() {
    setBusy(true);
    setMessage('');
    setUpdate(null);
    try {
      const response = await fetch(`https://api.github.com/repos/${RELEASE_REPOSITORY}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 404) { setMessage('No public release is available yet.'); return; }
      if (!response.ok) throw new Error('GitHub could not be reached. Try again later.');
      const available = parseAvailableUpdate(await response.json(), version.versionCode);
      setUpdate(available);
      if (!available) setMessage('You have the latest version.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to check for updates.');
    } finally { setBusy(false); }
  }

  async function download() {
    if (!update) return;
    try {
      if (Capacitor.getPlatform() === 'android') await device.openUpdate({ version: update.version });
      else window.open(update.downloadUrl, '_blank', 'noopener,noreferrer');
    } catch { setMessage('Unable to open the download.'); }
  }

  return <section className="fw-card space-y-2 p-3 sm:p-4">
    <h2 className="font-semibold">App updates</h2>
    <p className="text-xs text-[var(--fw-text-muted)]">Version {version.versionName}</p>
    <button type="button" className="fw-btn-secondary flex min-h-11 items-center gap-2 px-3 text-sm" disabled={busy} onClick={() => void check()}>
      <RefreshCw size={16} /> {busy ? 'Checking…' : 'Check for updates'}
    </button>
    {update && <div className="space-y-2">
      <p className="text-sm font-semibold">Version {update.version} is available</p>
      {update.notes && <p className="whitespace-pre-wrap text-xs text-[var(--fw-text-muted)]">{update.notes}</p>}
      <button type="button" className="fw-btn-primary flex min-h-11 items-center gap-2 px-3 text-sm" onClick={() => void download()}>
        <Download size={16} /> Download APK
      </button>
      <p className="text-xs text-[var(--fw-text-muted)]">Install the downloaded APK over the current app to keep your data.</p>
    </div>}
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
