import { useRef, useState } from 'react';
import { Camera, UserRound, X } from 'lucide-react';
import type { UserProfile } from '../../shared/types';
import { api, isFirestoreSession } from '../lib/api';
import { prepareProfilePhoto } from '../lib/profilePhoto';

export function ProfilePhotoEditor({ user, onUpdated }: { user: UserProfile; onUpdated: (user: UserProfile) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState(false);
  const available = user.isDemo || isFirestoreSession();

  async function choose(file?: File) {
    if (!file) return;
    setBusy(true); setError(''); setRemoving(false); setPreview(null);
    try { setPreview(await prepareProfilePhoto(file)); }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not read this image.'); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  }
  async function save(photo: string | null) {
    setBusy(true); setError('');
    try {
      if (user.isDemo) onUpdated({ ...user, avatarUrl: photo || '', hasCustomAvatar: !!photo });
      else {
        const result = await api.setProfilePhoto(photo);
        onUpdated(result.user);
      }
      setPreview(null); setRemoving(false); setFailed(false);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save your photo.'); }
    finally { setBusy(false); }
  }
  const image = preview || user.avatarUrl;
  return <div className="mb-4 space-y-2" aria-label="Profile photo">
    <div className="flex flex-nowrap items-center gap-2">
      <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-[var(--fw-primary-soft)] text-[var(--fw-primary)]">
        {image && !failed ? <img src={image} alt="Profile photo" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="size-full object-cover"/> : <UserRound size={28}/>}
      </div>
      <div className="flex min-w-0 flex-nowrap items-center gap-1.5">
        <button type="button" disabled={!available || busy} onClick={() => { setFailed(false); input.current?.click(); }}
          className="fw-btn-secondary inline-flex min-h-9 shrink-0 items-center gap-1 whitespace-nowrap px-2 text-xs"><Camera size={14}/> Edit photo</button>
        {user.avatarUrl && <button type="button" disabled={!available || busy} onClick={() => { setPreview(null); setRemoving(true); }}
          className="fw-btn-secondary inline-flex min-h-9 shrink-0 items-center gap-1 whitespace-nowrap px-2 text-xs"><X size={14}/> Remove photo</button>}
      </div>
    </div>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => void choose(e.target.files?.[0])}/>
    {preview && <div className="flex gap-2">
      <button type="button" disabled={busy} className="fw-btn-primary min-h-10 px-3 text-sm" onClick={() => void save(preview)}>Save photo</button>
      <button type="button" className="fw-btn-secondary min-h-10 px-3 text-sm" onClick={() => setPreview(null)}>Cancel</button>
    </div>}
    {removing && <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} className="fw-btn-secondary min-h-10 px-3 text-sm" onClick={() => void save(null)}>Confirm removal</button>
      <button type="button" className="fw-btn-secondary min-h-10 px-3 text-sm" onClick={() => setRemoving(false)}>Cancel</button>
    </div>}
    <p className="text-xs text-[var(--fw-text-muted)]">JPEG, PNG or WebP up to 10 MB.</p>
    {user.isDemo && <p className="text-xs text-[var(--fw-text-muted)]">Demo photo changes last for this preview session.</p>}
    {!available && <p className="text-xs">Sign in to a verified account to edit your photo.</p>}
    {error && <p role="alert" className="text-sm text-[var(--fw-expense)]">{error}</p>}
  </div>;
}
