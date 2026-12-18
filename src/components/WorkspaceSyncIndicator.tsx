import { useEffect, useState } from 'react';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import type { WorkspaceSyncStatus } from '../lib/firestoreDb';
import { CloudSyncDialog } from './CloudSyncDialog';
import { lastCloudSnapshotError } from '../lib/cloudSnapshots';

export function WorkspaceSyncIndicator({ status, onRetry, uid, onRestored }: {
  status?: WorkspaceSyncStatus; onRetry?: () => void; uid: string; onRestored: () => Promise<void>;
}) {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [showCloud, setShowCloud] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(() => lastCloudSnapshotError(uid));
  useEffect(() => {
    const update = () => setSnapshotError(lastCloudSnapshotError(uid));
    update();
    window.addEventListener('wallet-cloud-snapshot-status', update);
    return () => window.removeEventListener('wallet-cloud-snapshot-status', update);
  }, [uid]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  if (!status) return null;
  const state = !online ? 'offline' : status;
  const label = {
    offline: 'Offline · Cloud sync will resume when connected',
    connecting: 'Waiting for cloud connection',
    pending: 'Changes waiting for cloud sync',
    connected: 'Cloud connected',
    error: 'Cloud sync unavailable · Check your connection or sign in again',
  }[state];
  const Icon = state === 'offline' || state === 'error' ? CloudOff
    : state === 'pending' || state === 'connecting' ? RefreshCw : Cloud;
  return <><div role="status" className={`mb-3 inline-flex flex-wrap items-center gap-2 rounded-lg px-3 py-1.5 text-xs ${
    state === 'connected' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
  }`}>
    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{label}
    {state === 'error' && onRetry && <button type="button" onClick={onRetry}
      className="rounded px-1 font-semibold underline underline-offset-2">Retry</button>}
    {snapshotError && <span className="font-semibold text-red-700 dark:text-red-400">Snapshot failed</span>}
    <button type="button" onClick={() => setShowCloud(true)} className="rounded px-1 font-semibold underline underline-offset-2">Cloud options</button>
  </div>{showCloud && <CloudSyncDialog uid={uid} onClose={() => setShowCloud(false)} onRestored={onRestored}/>}</>;
}
