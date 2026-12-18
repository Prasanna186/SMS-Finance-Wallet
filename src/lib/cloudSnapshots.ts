import { doc, collection, getDocFromServer, getDocsFromServer, query, runTransaction, serverTimestamp, where } from 'firebase/firestore';
import { auth, db } from './firebase';
import { firestoreDb } from './firestoreDb';
import { CLOUD_SNAPSHOT_MAX_BYTES, cloudSnapshotSlot, sameUtcDay } from '../../shared/cloudSnapshots';
import { sanitizeWorkspaceBackupBundle } from '../../shared/financeEngine';
import type { WorkspaceBackupBundle } from '../../shared/types';

function uidForSnapshots(): string {
  const user = auth.currentUser;
  if (!user?.emailVerified) throw new Error('Sign in with a verified account to use cloud snapshots.');
  return user.uid;
}

const preferenceKey = (uid: string) => `wallet-cloud-snapshots:${uid}`;
const failureKey = (uid: string) => `wallet-cloud-snapshot-error:${uid}`;
const inFlight = new Map<string, Promise<void>>();
export function lastCloudSnapshotError(uid: string): string | null {
  try { return localStorage.getItem(failureKey(uid)); } catch { return null; }
}
export function cloudSnapshotsEnabled(uid: string): boolean {
  try { return localStorage.getItem(preferenceKey(uid)) === 'enabled'; } catch { return false; }
}
export function setCloudSnapshotsEnabled(uid: string, enabled: boolean): void {
  if (enabled) localStorage.setItem(preferenceKey(uid), 'enabled');
  else localStorage.removeItem(preferenceKey(uid));
}

export function createCloudSnapshot(): Promise<void> {
  const uid = uidForSnapshots();
  const current = inFlight.get(uid);
  if (current) return current;
  const task = saveCloudSnapshot(uid).then(() => {
    try { localStorage.removeItem(failureKey(uid)); } catch { /* Storage unavailable. */ }
    window.dispatchEvent(new Event('wallet-cloud-snapshot-status'));
  }).catch(error => {
    try { localStorage.setItem(failureKey(uid), error instanceof Error ? error.message : 'Cloud snapshot failed.'); } catch { /* Storage unavailable. */ }
    window.dispatchEvent(new Event('wallet-cloud-snapshot-status'));
    throw error;
  }).finally(() => inFlight.delete(uid));
  inFlight.set(uid, task);
  return task;
}

async function saveCloudSnapshot(uid: string): Promise<void> {
  const now = Date.now();
  const marker = `wallet-cloud-snapshot-day:${uid}`;
  const day = Math.floor(now / 86400000);
  if (localStorage.getItem(marker) === String(day)) return;
  const ref = doc(db, 'users', uid, 'cloudSnapshots', cloudSnapshotSlot(now));
  const existing = await getDocFromServer(ref);
  if (existing.exists() && sameUtcDay(existing.data().updatedAt.toMillis(), now)) {
    localStorage.setItem(marker, String(day));
    return;
  }
  await firestoreDb.verifyCloudData();
  const bundle = await firestoreDb.exportBackup();
  const payload = JSON.stringify(bundle);
  if (new TextEncoder().encode(payload).byteLength > CLOUD_SNAPSHOT_MAX_BYTES) {
    throw new Error('This wallet exceeds the cloud snapshot limit. Use Export data for a full backup.');
  }
  if (uidForSnapshots() !== uid) throw new Error('Your session changed. Sign in again.');
  await runTransaction(db, async transaction => {
    const current = await transaction.get(ref);
    if (current.exists() && sameUtcDay(current.data().updatedAt.toMillis(), now)) return;
    transaction.set(ref, { userId: uid, payload, updatedAt: serverTimestamp() });
  });
  localStorage.setItem(marker, String(day));
}

export async function listCloudSnapshots(): Promise<Array<{ id: string; updatedAt: string }>> {
  const uid = uidForSnapshots();
  const snapshots = await getDocsFromServer(query(collection(db, 'users', uid, 'cloudSnapshots'), where('userId', '==', uid)));
  if (uidForSnapshots() !== uid) throw new Error('Your session changed. Sign in again.');
  return snapshots.docs.map(d => ({ id: d.id, updatedAt: d.data().updatedAt.toDate().toISOString() }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function readCloudSnapshot(id: string): Promise<WorkspaceBackupBundle> {
  const uid = uidForSnapshots();
  if (!['slot0', 'slot1', 'slot2'].includes(id)) throw new Error('Invalid snapshot.');
  const snapshot = await getDocFromServer(doc(db, 'users', uid, 'cloudSnapshots', id));
  if (uidForSnapshots() !== uid) throw new Error('Your session changed. Sign in again.');
  if (!snapshot.exists()) throw new Error('This snapshot is no longer available.');
  return sanitizeWorkspaceBackupBundle(JSON.parse(snapshot.data().payload), uid);
}
