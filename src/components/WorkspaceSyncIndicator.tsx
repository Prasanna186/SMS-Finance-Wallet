import { useEffect, useState } from 'react';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import type { WorkspaceSyncStatus } from '../lib/firestoreDb';

export function WorkspaceSyncIndicator({ status }: { status?: WorkspaceSyncStatus }) {
  const [online, setOnline] = useState(() => navigator.onLine);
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
  return <div role="status" className={`mb-3 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs ${
    state === 'connected' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : 'bg-amber-500/10 text-amber-800 dark:text-amber-300'
  }`}>
    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />{label}
  </div>;
}
