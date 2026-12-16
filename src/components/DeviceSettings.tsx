import { registerPlugin } from '@capacitor/core';
import { useEffect, useState } from 'react';

type Status = {locked:boolean;lockAvailable:boolean;alerts:boolean;systemNotifications:boolean;widgetBalances:boolean};
export const device = registerPlugin<{
  status():Promise<Status>;
  toggleLock():Promise<void>;
  reminders(options:{enable:boolean}):Promise<void>;
  systemNotifications(options:{enable:boolean}):Promise<void>;
  testNotification():Promise<void>;
  openNotificationSettings():Promise<void>;
  clearNotifications():Promise<void>;
  notificationEvent(options:{owner:string;key:string;route:string}):Promise<void>;
  consumeNotificationRoute():Promise<{route:string}>;
  addListener(event:'walletNotificationOpened', listener:()=>void):Promise<{remove:()=>Promise<void>}>;
  syncDays(options:{days:string}):Promise<void>;
  syncLoanDates(options:{dates:string}):Promise<void>;
  syncNotificationTypes(options:{bank:boolean;payment:boolean}):Promise<void>;
  syncWidget(options:{budget:string;payments:string;balance?:string}):Promise<void>;
  widgetBalances(options:{enable:boolean}):Promise<void>;
  clearWidget():Promise<void>;
  addWidget():Promise<{requested:boolean}>;
}>('WalletDevice');

export function DeviceSettings({bills}:{bills:boolean}) {
  const [status,setStatus] = useState<Status>();
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    device.status().then(setStatus).catch(()=>setMessage('Device preferences unavailable.'));
  },[]);
  async function toggle(lock:boolean) {
    setBusy(true);
    setMessage('');
    try {
      if (lock) await device.toggleLock();
      else await device.reminders({enable:!status?.alerts});
      setStatus(await device.status());
    } catch(e) {
      setMessage(e instanceof Error ? e.message : 'Could not update this setting.');
    } finally { setBusy(false); }
  }
  async function notificationAction(action: 'toggle'|'test'|'settings') {
    setBusy(true);
    setMessage('');
    try {
      if (action === 'toggle') {
        await device.systemNotifications({enable:!status?.systemNotifications});
        setStatus(await device.status());
        window.dispatchEvent(new Event('walletNotificationsChanged'));
      } else if (action === 'test') {
        await device.testNotification();
        setMessage('Test notification sent. Check your notification shade.');
      } else await device.openNotificationSettings();
    } catch(e) {
      setMessage(e instanceof Error ? e.message : 'Could not update notifications.');
    } finally { setBusy(false); }
  }
  async function addWidget() {
    try {
      const result = await device.addWidget();
      setMessage(result.requested ? 'Confirm the widget placement on your home screen.' :
        'Touch and hold your home screen, choose Widgets, then SMS Finance Wallet.');
    } catch { setMessage('Add the widget from your Android home screen’s Widgets menu.'); }
  }
  async function toggleWidgetBalances() {
    setBusy(true);
    setMessage('');
    try {
      await device.widgetBalances({ enable: !status?.widgetBalances });
      setStatus(await device.status());
      window.dispatchEvent(new Event('walletNotificationsChanged'));
    } catch { setMessage('Could not update widget privacy.'); }
    finally { setBusy(false); }
  }
  return <section className="fw-card mb-4 space-y-4 p-4">
    <h2 className="font-semibold">On this phone</h2>
    <div className="flex items-center justify-between gap-4">
      <div><h3 className="text-sm font-medium">System notifications</h3>
        <p className="mt-1 text-xs opacity-75">Show wallet alerts and bank review notifications in your Android notification shade.</p></div>
      <button className="fw-btn-secondary min-h-11 min-w-16 text-sm" role="switch" aria-label="System notifications"
        aria-checked={!!status?.systemNotifications} disabled={busy || !status}
        onClick={()=>void notificationAction('toggle')}>{status?.systemNotifications?'On':'Off'}</button>
    </div>
    <div className="flex flex-wrap gap-2">
      <button className="fw-btn-secondary min-h-11 px-3 text-sm" disabled={busy || !status?.systemNotifications}
        onClick={()=>void notificationAction('test')}>Send test notification</button>
      <button className="fw-btn-secondary min-h-11 px-3 text-sm" disabled={busy}
        onClick={()=>void notificationAction('settings')}>Android notification settings</button>
    </div>
    <div className="space-y-2">
      <h3 className="text-sm font-medium">Home-screen widget</h3>
      <p className="text-xs opacity-75">Add a compact budget and upcoming card summary to your home screen.</p>
      <button className="fw-btn-secondary min-h-11 px-3 text-sm" onClick={() => void addWidget()}>Add widget</button>
      <div className="flex items-center justify-between gap-4">
        <p className="text-xs opacity-75">Show tracked balances on the home screen. Anyone viewing your phone may see them.</p>
        <button className="fw-btn-secondary min-h-11 min-w-16 text-sm" role="switch" aria-label="Show widget balances"
          aria-checked={!!status?.widgetBalances} disabled={busy || !status}
          onClick={() => void toggleWidgetBalances()}>{status?.widgetBalances ? 'On' : 'Off'}</button>
      </div>
    </div>
    {(['locked','alerts'] as const).map(key=>{
      const lock=key==='locked';
      const label=lock?'Biometric app lock':'Bill and loan reminders';
      return <div key={key} className="flex items-center justify-between gap-4">
        <div><h3 className="text-sm font-medium">{label}</h3>
          <p className="mt-1 text-xs opacity-75">{lock
            ? status && !status.lockAvailable && !status.locked
              ? 'Requires Android 11 or newer and a device screen lock. Set one up in Android Settings.'
              : 'Lock the wallet when you leave. Unlock with a supported biometric or your device PIN, pattern or password.'
            : bills ? 'Get a reminder the day before and on saved card and upcoming loan due dates.'
            : 'Enable upcoming bill reminders in wallet preferences first.'}</p>
        </div>
        <button className="fw-btn-secondary min-h-11 min-w-16 text-sm" role="switch" aria-label={label}
          aria-checked={!!status?.[key]} disabled={busy || !status || (lock && !status.lockAvailable && !status.locked) || (!lock && !bills && !status.alerts)}
          onClick={()=>toggle(lock)}>{status?.[key]?'On':'Off'}</button>
      </div>;
    })}
    {message && <p role="status" className="text-sm">{message}</p>}
  </section>;
}
