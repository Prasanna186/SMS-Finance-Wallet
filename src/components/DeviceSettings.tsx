import { registerPlugin } from '@capacitor/core';
import { useEffect, useState } from 'react';

type Status = {locked:boolean;lockAvailable:boolean;alerts:boolean};
export const device = registerPlugin<{
  status():Promise<Status>;
  toggleLock():Promise<void>;
  reminders(options:{enable:boolean}):Promise<void>;
  syncDays(options:{days:string}):Promise<void>;
  syncLoanDates(options:{dates:string}):Promise<void>;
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
  return <section className="fw-card mb-4 space-y-4 p-4">
    <h2 className="font-semibold">On this phone</h2>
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
    {message && <p role="alert" className="text-sm text-red-500">{message}</p>}
  </section>;
}
