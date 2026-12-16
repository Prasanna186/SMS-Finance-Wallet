import { useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import type { UserProfile } from '../../shared/types';
import { api, isFirestoreSession } from '../lib/api';
import { prepareProfilePhoto } from '../lib/profilePhoto';

export function ProfilePhotoEditor({ user, onUpdated }: { user: UserProfile; onUpdated: (user: UserProfile) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const available = isFirestoreSession();

  async function choose(file?: File) {
    if (!file) return;
    setBusy(true); setError(''); setMessage(''); setRemoving(false); setPreview(null);
    try { setPreview(await prepareProfilePhoto(file)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not read this image.'); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  }
  async function save(photo: string | null) {
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await api.setProfilePhoto(photo);
      onUpdated(result.user);
      setPreview(null); setRemoving(false);
      setMessage(photo ? 'Profile photo saved.' : 'Profile photo removed.');
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save your photo.'); }
    finally { setBusy(false); }
  }
  return <section className="fw-card space-y-3 p-4 sm:p-5" aria-label="Profile photo">
    <h2 className="font-semibold">Profile photo</h2>
    <p className="text-xs text-[var(--fw-text-muted)]">Choose a JPEG, PNG or WebP image up to 10 MB. A square crop is saved to your account.</p>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => void choose(e.target.files?.[0])} />
    {preview && <img src={preview} alt="New profile photo preview" className="size-20 rounded-full object-cover" />}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!available || busy} className="fw-btn-secondary inline-flex min-h-11 items-center gap-2 px-3 text-sm disabled:opacity-50" onClick={() => input.current?.click()}><Camera size={16}/> Choose photo</button>
      {preview && <>
        <button type="button" disabled={busy} className="fw-btn-primary min-h-11 px-3 text-sm" onClick={() => void save(preview)}>Save photo</button>
        <button type="button" disabled={busy} className="fw-btn-secondary min-h-11 px-3 text-sm" onClick={() => setPreview(null)}>Cancel</button>
      </>}
      {user.hasCustomAvatar && !preview && !removing && <button type="button" disabled={busy} className="fw-btn-secondary min-h-11 px-3 text-sm" onClick={() => setRemoving(true)}>Remove photo</button>}
      {removing && <>
        <button type="button" disabled={busy} className="fw-btn-secondary min-h-11 px-3 text-sm text-[var(--fw-expense)]" onClick={() => void save(null)}>Confirm removal</button>
        <button type="button" disabled={busy} className="fw-btn-secondary min-h-11 px-3 text-sm" onClick={() => setRemoving(false)}>Cancel</button>
      </>}
    </div>
    {!available && <p className="text-xs">Sign in with a verified account to save a photo.</p>}
    {message && <p role="status" className="text-sm text-[var(--fw-income)]">{message}</p>}
    {error && <p role="alert" className="text-sm text-[var(--fw-expense)]">{error}</p>}
  </section>;
}
