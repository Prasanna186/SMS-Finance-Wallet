export type WorkspaceSyncStatus = 'connecting' | 'pending' | 'connected' | 'error';

export type CollectionSyncState = { fromCache: boolean; pending: boolean; error?: boolean };

export function shouldRefreshLoanSnapshot(state: CollectionSyncState, changeCount: number, hadPendingWrites: boolean): boolean {
  return !state.fromCache && !state.pending && (changeCount > 0 || hadPendingWrites);
}

export function getWorkspaceSyncStatus(states: CollectionSyncState[], expected: number): WorkspaceSyncStatus {
  if (states.some(state => state.error)) return 'error';
  if (states.some(state => state.pending)) return 'pending';
  if (states.length < expected || states.some(state => state.fromCache)) return 'connecting';
  return 'connected';
}
