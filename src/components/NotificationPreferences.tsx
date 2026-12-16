import { useState } from 'react';
import { NOTIFICATION_TYPES, type NotificationType, type WalletExtras } from '../../shared/walletExtras';
import { updateWalletExtras } from '../lib/walletExtras';

const labels: Record<NotificationType, string> = {
  budget: 'Budget thresholds', payment: 'Bill and loan reminders', bank: 'Bank SMS reviews',
  savings: 'Savings updates', insight: 'Financial insights',
};
export function NotificationPreferences({ uid, extras, ready, error }: {
  uid: string; extras: WalletExtras; ready?: boolean; error?: string;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function toggle(key: NotificationType, enabled: boolean) {
    setBusy(true); setMessage('');
    try {
      await updateWalletExtras(uid, c => ({ ...c, notificationTypes: { ...c.notificationTypes, [key]: enabled } }));
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Could not save notification preferences.'); }
    finally { setBusy(false); }
  }
  return <section className="fw-card mb-4 space-y-3 p-4">
    <h2 className="font-semibold">Notification categories</h2>
    <p className="text-sm opacity-75">Choose which alerts can appear in the Android notification shade. Device permissions and the main alert switches still apply.</p>
    {NOTIFICATION_TYPES.map(key => <label key={key} className="flex min-h-11 items-center justify-between gap-3 text-sm">
      {labels[key]}<input type="checkbox" className="h-5 w-5 accent-[var(--fw-primary)]" checked={extras.notificationTypes[key]}
        disabled={!ready || busy} onChange={e => void toggle(key, e.target.checked)} />
    </label>)}
    {(error || message) && <p role="alert" className="text-sm">{message || error}</p>}
  </section>;
}
