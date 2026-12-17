import { useState } from 'react';
import type { UserProfile } from '../../shared/types';
import { auth, requestEmailChange } from '../lib/firebase';

export function ProfileEmailEditor({ user, onPendingChange }: { user: UserProfile; onPendingChange: (pending: boolean) => void }) {
  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const linkedPassword = auth.currentUser?.providerData.some(p => p.providerId === 'password');
  const available = !user.isDemo && !!auth.currentUser?.emailVerified;
  async function requestChange() {
    setError(''); setMessage('');
    const next = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next) || next.length > 254 || next.toLowerCase() === user.email.toLowerCase()) {
      setError('Enter a different, valid email address.'); return;
    }
    if (linkedPassword && !password) { setError('Enter your current password to verify your identity.'); return; }
    setBusy(true);
    try {
      await requestEmailChange(next, linkedPassword ? 'password' : 'google', password || undefined);
      onPendingChange(false);
      setMessage('Verification sent to the new email. Open the link, then sign in with your updated email.');
    } catch (err) {
      const code = typeof err === 'object' && err && 'code' in err ? String(err.code) : '';
      setError(code === 'auth/email-already-in-use' ? 'This email is already in use.'
        : code === 'auth/invalid-credential' || code === 'auth/wrong-password' ? 'Incorrect sign-in credentials.'
        : code === 'auth/too-many-requests' ? 'Too many attempts. Please try again later.'
        : 'Could not request the email change. Verify your sign-in and connection.');
    } finally { setPassword(''); setBusy(false); }
  }
  return <div className="space-y-2">
    <label className="block text-sm font-medium">Email address
      <input type="email" autoComplete="email" value={email} maxLength={254} onChange={e => {
        setEmail(e.target.value); setMessage(''); setError('');
        onPendingChange(e.target.value.trim().toLowerCase() !== user.email.toLowerCase());
      }}
        className="fw-input mt-1.5 w-full px-3 py-2.5 text-sm"/>
    </label>
    {email.trim().toLowerCase() !== user.email.toLowerCase() && linkedPassword && <label className="block text-sm font-medium">Current password
      <input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}
        className="fw-input mt-1.5 w-full px-3 py-2.5 text-sm"/>
    </label>}
    <button type="button" disabled={!available || busy || email.trim().toLowerCase() === user.email.toLowerCase()}
      onClick={() => void requestChange()} className="fw-btn-secondary min-h-10 px-3 text-sm disabled:opacity-50">
      {busy ? 'Sending…' : 'Send verification email'}
    </button>
    <p className="text-xs text-[var(--fw-text-muted)]">Your email changes after you verify the new address.</p>
    {!available && <p className="text-xs text-[var(--fw-text-muted)]">Sign in to a verified account to change your email.</p>}
    {message && <p role="status" className="text-sm text-[var(--fw-income)]">{message}</p>}
    {error && <p role="alert" className="text-sm text-[var(--fw-expense)]">{error}</p>}
  </div>;
}
