import React, { useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.ts';
import { auth, type DeletionProvider } from '../lib/firebase.ts';
import { getPrivacyContact } from '../lib/privacyContact.ts';

function deletionError(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  if (['auth/wrong-password', 'auth/invalid-credential'].includes(code)) return 'The credentials were not accepted. Please try again.';
  if (code === 'auth/user-mismatch') return 'Choose the Google account linked to this wallet.';
  if (code.includes('popup') || code.includes('cancel')) return 'Sign-in was cancelled or blocked. Please try again.';
  if (code === 'auth/requires-recent-login') return 'Sign in again and retry deletion.';
  return 'Deletion could not be completed. Some data may already have been removed. Check your connection and retry.';
}

export function AccountPrivacyControls({ demo, onDeleted, deletionOnly = false, onCancel, onBusyChange }: {
  demo: boolean; onDeleted: () => void; deletionOnly?: boolean; onCancel?: () => void; onBusyChange?: (busy: boolean) => void;
}) {
  const [confirm, setConfirm] = useState(deletionOnly);
  const [password, setPassword] = useState('');
  const [chosen, setChosen] = useState<DeletionProvider | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const providers: DeletionProvider[] = auth.currentUser
    ? (['google', 'password'] as const).filter(p => auth.currentUser?.providerData.some(d => d.providerId === (p === 'google' ? 'google.com' : 'password')))
    : ['password'];
  const provider = chosen && providers.includes(chosen) ? chosen : providers[0];
  const contact = getPrivacyContact();
  const cancel = () => { setConfirm(false); setPassword(''); setError(''); setChosen(null); if (deletionOnly) onCancel?.(); };
  async function remove(e: React.FormEvent) {
    e.preventDefault();
    if (!provider || (provider === 'password' && !password)) return;
    setBusy(true); onBusyChange?.(true); setError('');
    try {
      await api.deleteAccount(provider, provider === 'password' ? password : undefined);
      setPassword('');
      onDeleted();
    } catch (err) { setError(deletionError(err)); }
    finally { setBusy(false); onBusyChange?.(false); }
  }
  return <section className={deletionOnly ? 'space-y-3' : 'fw-card space-y-4 p-4 sm:p-6'} aria-label="Privacy and account deletion">
    {!deletionOnly && <>
    <div className="flex items-center gap-2 font-semibold"><ShieldCheck size={18} /> Privacy controls</div>
    <details className="text-sm">
      <summary className="cursor-pointer font-medium">Privacy information</summary>
      <div className="mt-2 space-y-2 text-[var(--fw-text-muted)]">
        <p>Your profile and wallet records are stored in Firebase. Optional bank alert detection processes incoming SMS on this device and queues matching summaries for review. Confirmed imports are saved to your wallet.</p>
        <p>When you ask the AI assistant a question, your question and financial context may be sent to the configured AI service. Review exports before sharing them.</p>
        <p>Wallet records remain stored until you remove them or delete your account. Deleting the account does not remove copies you have exported.</p>
        <p>You can disable SMS detection in settings and delete your account below. Export a backup first if you need a copy. Copies you have exported remain under your control.</p>
        {contact && <p>Privacy contact <a className="underline" href={'mailto:' + contact}>{contact}</a></p>}
      </div>
    </details>
    </>}
    <div className={deletionOnly ? '' : 'border-t border-slate-400/20 pt-4'}>
      <h3 className="flex items-center gap-2 text-sm font-semibold text-red-500"><ShieldAlert size={17} /> Delete account and wallet data</h3>
      <p className="mt-1 text-xs text-[var(--fw-text-muted)]">Permanently removes your login and stored wallet records. This cannot be undone.</p>
      {demo ? <p className="mt-2 text-xs">The shared demo account cannot be deleted.</p> : !confirm ?
        <button type="button" className="fw-btn-secondary mt-3 px-3 py-2 text-sm" onClick={() => setConfirm(true)}>Delete account</button> :
        <form onSubmit={remove} className="mt-3 space-y-3">
          <p className="text-sm">Confirm your sign-in to permanently delete this account.</p>
          {providers.length > 1 && <label className="block text-sm">Sign-in method
            <select className="fw-input mt-1 block w-full p-2" value={provider} onChange={e => { setChosen(e.target.value as DeletionProvider); setPassword(''); }}>
              {providers.map(p => <option key={p} value={p}>{p === 'google' ? 'Google' : 'Password'}</option>)}
            </select>
          </label>}
          {provider === 'password' && <label className="block text-sm">Current password
            <input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} className="fw-input mt-1 block w-full p-2" />
          </label>}
          {!provider && <p role="alert" className="text-sm text-red-500">This sign-in method is unsupported. Contact support.</p>}
          {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !provider || (provider === 'password' && !password)} className="rounded-lg bg-red-600 px-3 py-2 text-sm text-white disabled:opacity-50">{busy ? 'Deleting…' : provider === 'google' ? 'Verify with Google and delete' : 'Confirm permanent deletion'}</button>
            <button type="button" disabled={busy} onClick={cancel} className="fw-btn-secondary px-3 py-2 text-sm">Cancel</button>
          </div>
        </form>}
    </div>
  </section>;
}
