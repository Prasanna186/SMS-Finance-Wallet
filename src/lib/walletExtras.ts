import { useEffect, useState } from 'react';
import { doc, getDocFromServer, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from './firebase';
import { defaultWalletExtras, mergeWalletExtras, sanitizeWalletExtras, type WalletExtras } from '../../shared/walletExtras';

function reference(uid: string) {
  if (!uid || auth.currentUser?.uid !== uid || !auth.currentUser.emailVerified)
    throw new Error('Sign in with a verified account to sync wallet preferences and shared expenses.');
  return doc(db, 'users', uid, 'walletExtras', 'settings');
}
function decode(payload: unknown): WalletExtras {
  if (typeof payload !== 'string') return defaultWalletExtras();
  try { return sanitizeWalletExtras(JSON.parse(payload)); }
  catch { throw new Error('Unable to read saved wallet preferences.'); }
}
export async function readWalletExtras(uid: string): Promise<WalletExtras> {
  const snap = await getDocFromServer(reference(uid));
  return snap.exists() ? decode(snap.data().payload) : defaultWalletExtras();
}
export async function updateWalletExtras(uid: string, change: (current: WalletExtras) => WalletExtras): Promise<WalletExtras> {
  const ref = reference(uid);
  return runTransaction(db, async transaction => {
    const snap = await transaction.get(ref);
    const current = snap.exists() ? decode(snap.data().payload) : defaultWalletExtras();
    const next = sanitizeWalletExtras(change(current));
    const payload = JSON.stringify(next);
    if (new TextEncoder().encode(payload).length > 80000) throw new Error('Wallet preferences exceed the storage limit.');
    transaction.set(ref, { userId: uid, payload, updatedAt: serverTimestamp() });
    return next;
  });
}
export async function restoreWalletExtras(uid: string, incoming: WalletExtras, preferences: boolean) {
  return updateWalletExtras(uid, current => mergeWalletExtras(current, incoming, preferences));
}
export function useWalletExtras(uid?: string) {
  const [state, setState] = useState<{ uid?: string; value: WalletExtras; ready?: boolean; error?: string }>({ value: defaultWalletExtras() });
  useEffect(() => {
    if (!uid) { setState({ value: defaultWalletExtras() }); return; }
    try {
      return onSnapshot(reference(uid), { includeMetadataChanges: true }, snap => {
        try { setState({ uid, value: snap.exists() ? decode(snap.data().payload) : defaultWalletExtras(),
          ready: snap.exists() || !snap.metadata.fromCache }); }
        catch (e) { setState({ uid, value: defaultWalletExtras(), error: String(e) }); }
      }, e => setState({ uid, value: defaultWalletExtras(), error: e.message }));
    } catch (e) { setState({ uid, value: defaultWalletExtras(), error: String(e) }); }
  }, [uid]);
  return state.uid === uid ? state : { uid, value: defaultWalletExtras(), ready: false, error: undefined };
}
