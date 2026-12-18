import { useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { WorkspaceBackupBundle } from '../../shared/types';
import { sanitizeWorkspaceBackupBundle } from '../../shared/financeEngine';
import { api } from '../lib/api';
import { decryptBackup, encryptBackup, isEncryptedBackup, MAX_BACKUP_BYTES, MAX_BACKUP_FILE_BYTES, type EncryptedBackup } from '../lib/backupCrypto';
import { cloudSnapshotsEnabled, createCloudSnapshot, lastCloudSnapshotError, listCloudSnapshots,
  readCloudSnapshot, setCloudSnapshotsEnabled } from '../lib/cloudSnapshots';

const backupDevice = registerPlugin<{ saveBackup(options: { filename: string; content: string }): Promise<void> }>('WalletDevice');

export function CloudSyncDialog({ uid, onClose, onRestored }: { uid: string; onClose: () => void; onRestored: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [enabled, setEnabled] = useState(() => cloudSnapshotsEnabled(uid));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(() => lastCloudSnapshotError(uid) ?? '');
  const [snapshots, setSnapshots] = useState<Array<{ id: string; updatedAt: string }> | null>(null);
  const [backup, setBackup] = useState<WorkspaceBackupBundle | null>(null);
  const [backupMode, setBackupMode] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [lockedBackup, setLockedBackup] = useState<EncryptedBackup | null>(null);
  const [unlockPassword, setUnlockPassword] = useState('');
  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    return () => { if (element?.open) element.close(); previous?.focus(); };
  }, []);
  async function perform(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try { await action(); }
    catch (err) { setError(err instanceof Error ? err.message : 'Cloud operation failed.'); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="transaction-sheet account-confirm-dialog cloud-sync-dialog" aria-labelledby="cloud-sync-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="space-y-3 text-sm">
      <h2 id="cloud-sync-title" className="font-semibold">Cloud sync</h2>
      <button type="button" disabled={busy} className="fw-btn-secondary min-h-9 px-3" onClick={() => void perform(async () => {
        const result = await api.verifyCloudData(); setMessage(`${result.documents} cloud documents verified.`);
      })}>Verify cloud data</button>
      <label className="flex items-center gap-2"><input type="checkbox" checked={enabled} disabled={busy} onChange={event => {
        const next = event.target.checked;
        void perform(async () => {
          if (next) await createCloudSnapshot();
          setCloudSnapshotsEnabled(uid, next); setEnabled(next);
          setMessage(next ? 'Daily snapshots enabled while the app is open and online.' : 'Automatic snapshots disabled.');
        });
      }}/><span>Daily cloud snapshots</span></label>
      <p className="text-xs text-[var(--fw-text-muted)]">Up to three snapshots, 150 KB each. The app must be open and online.</p>
      {!backup && !lockedBackup && <div className="space-y-2">
        <button type="button" disabled={busy} className="fw-btn-secondary min-h-9 px-3" onClick={() => setBackupMode(!backupMode)}>Export backup</button>
        {backupMode && <div className="space-y-2">
          <p className="text-xs">Encrypt your full backup with a password of at least 12 characters. Keep the password safe.</p>
          <input aria-label="Backup password" type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Backup password" className="w-full rounded-lg border p-2"/>
          <input aria-label="Confirm backup password" type="password" autoComplete="new-password" value={confirmation} onChange={e => setConfirmation(e.target.value)} placeholder="Confirm password" className="w-full rounded-lg border p-2"/>
          <button type="button" disabled={busy} className="fw-btn-primary px-3" onClick={() => void perform(async () => {
            if (password.length < 12 || password !== confirmation) throw new Error('Enter matching passwords of at least 12 characters.');
            await api.verifyCloudData();
            const content = JSON.stringify(await encryptBackup(JSON.stringify(await api.exportBackup()), password));
            const filename = `sms-finance-wallet-backup-${new Date().toISOString().slice(0, 10)}-encrypted.json`;
            if (Capacitor.getPlatform() === 'android') await backupDevice.saveBackup({ filename, content });
            else {
              const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
              const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
              window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
            setPassword(''); setConfirmation(''); setBackupMode(false); setMessage('Encrypted backup saved.');
          })}>Save encrypted backup</button>
        </div>}
        <label className="block text-xs">Import backup<input type="file" accept=".json,application/json" disabled={busy} className="mt-1 block w-full" onChange={event => {
          const file = event.currentTarget.files?.[0]; event.currentTarget.value = '';
          if (file) void perform(async () => {
            if (file.size > MAX_BACKUP_FILE_BYTES) throw new Error('Backup file is too large.');
            const parsed: unknown = JSON.parse(await file.text());
            if (isEncryptedBackup(parsed)) setLockedBackup(parsed);
            else {
              if (file.size > MAX_BACKUP_BYTES) throw new Error('Backup file is too large.');
              setBackup(sanitizeWorkspaceBackupBundle(parsed, uid));
            }
          });
        }}/></label>
      </div>}
      {lockedBackup && <div className="space-y-2">
        <input aria-label="Backup password" type="password" autoComplete="current-password" value={unlockPassword} onChange={e => setUnlockPassword(e.target.value)} placeholder="Backup password" className="w-full rounded-lg border p-2"/>
        <button type="button" disabled={busy} className="fw-btn-primary px-3" onClick={() => void perform(async () => {
          try { setBackup(sanitizeWorkspaceBackupBundle(await decryptBackup(lockedBackup, unlockPassword), uid)); setLockedBackup(null); }
          finally { setUnlockPassword(''); }
        })}>Unlock backup</button>
        <button type="button" disabled={busy} className="fw-btn-secondary px-3" onClick={() => { setLockedBackup(null); setUnlockPassword(''); }}>Cancel</button>
      </div>}
      {!backup && <button type="button" disabled={busy} className="fw-btn-secondary min-h-9 px-3" onClick={() => void perform(async () => {
        setSnapshots(await listCloudSnapshots());
      })}>View snapshots</button>}
      {!backup && snapshots && (snapshots.length ? snapshots.map(item => <button key={item.id} type="button" disabled={busy}
        className="fw-btn-secondary block min-h-9 w-full px-2 text-left text-xs" onClick={() => void perform(async () => {
          setBackup(await readCloudSnapshot(item.id));
        })}>Review {new Date(item.updatedAt).toLocaleString()}</button>) : <p>No snapshots available.</p>)}
      {backup && <div className="space-y-2">
        <p>Merge {backup.accounts.length} accounts and {backup.transactions.length} transactions with this wallet? Existing records are kept.</p>
        <div className="flex gap-2"><button type="button" disabled={busy} className="fw-btn-secondary px-2" onClick={() => setBackup(null)}>Back</button>
          <button type="button" disabled={busy} className="fw-btn-primary px-2" onClick={() => void perform(async () => {
            await api.restoreBackup(backup); setBackup(null); setSnapshots(null); await onRestored(); setMessage('Snapshot merged.');
          })}>Merge snapshot</button></div>
      </div>}
      {error && <p role="alert" className="break-words text-xs text-red-600">{error}</p>}
      {message && <p role="status" className="text-xs text-[var(--fw-text-muted)]">{message}</p>}
      <div className="flex justify-end"><button type="button" disabled={busy} onClick={onClose} className="fw-btn-secondary px-3">Close</button></div>
    </div>
  </dialog>;
}
