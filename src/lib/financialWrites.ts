import { collection, doc, getDocsFromServer, query, runTransaction, serverTimestamp, where,
  type Firestore } from 'firebase/firestore';

/** Firestore may return fields in a different order on separate reads. */
export function fingerprintDocument(data: Record<string, unknown>): string {
  return JSON.stringify(data, (_key, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
  });
}

async function linkedEntries(db: Firestore, uid: string, id: string) {
  return getDocsFromServer(query(collection(db, 'users', uid, 'ledgerEntries'),
    where('userId', '==', uid), where('transactionId', '==', id)));
}

/** Commit the transaction and its ledger entries together, rejecting stale edits. */
export async function commitLedgerEdit(db: Firestore, uid: string, id: string, originalData: string,
  patch: Record<string, unknown>, entries: Array<{ id: string; data: Record<string, unknown> }>) {
  const old = await linkedEntries(db, uid, id);
  await runTransaction(db, async batch => {
    const ref = doc(db, 'users', uid, 'transactions', id);
    const live = await batch.get(ref);
    if (!live.exists() || fingerprintDocument(live.data()) !== originalData) {
      throw new Error('This transaction changed on another device. Refresh and try again.');
    }
    for (const ledger of old.docs) {
      const current = await batch.get(ledger.ref);
      if (!current.exists() || current.data().transactionId !== id) throw new Error('The ledger changed. Refresh and try again.');
    }
    for (const key of new Set([patch.accountId, patch.toAccountId])) {
      if (typeof key !== 'string' || !key) continue;
      const account = await batch.get(doc(db, 'users', uid, 'accounts', key));
      if (!account.exists() || account.data().userId !== uid || account.data().archived) {
        throw new Error('The selected account is no longer available.');
      }
    }
    batch.update(ref, patch);
    for (const ledger of old.docs) batch.delete(ledger.ref);
    for (const ledger of entries) batch.set(doc(db, 'users', uid, 'ledgerEntries', ledger.id), ledger.data);
  });
}

/** Move a transaction to the recycle bin and remove its ledger entries atomically. */
export async function archiveLedgerTransaction(db: Firestore, uid: string, id: string, originalData: string) {
  const linked = await linkedEntries(db, uid, id);
  await runTransaction(db, async batch => {
    const active = doc(db, 'users', uid, 'transactions', id);
    const archived = doc(db, 'users', uid, 'transactions', 'recycle_' + id);
    const current = await batch.get(active);
    if (!current.exists() || fingerprintDocument(current.data()) !== originalData || (await batch.get(archived)).exists()) {
      throw new Error('The transaction changed. Refresh the ledger before deleting.');
    }
    if (current.data().type === 'GOAL_FUNDING') throw new Error('Undo this funding from the Goals screen.');
    for (const entry of linked.docs) {
      const live = await batch.get(entry.ref);
      if (!live.exists() || live.data().transactionId !== id) throw new Error('The ledger changed. Refresh and try again.');
    }
    batch.set(archived, { ...current.data(), id: archived.id, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    batch.delete(active);
    for (const entry of linked.docs) batch.delete(entry.ref);
  });
}
