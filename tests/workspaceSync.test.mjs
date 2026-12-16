import test from 'node:test';
import assert from 'node:assert/strict';
import { getWorkspaceSyncStatus, shouldRefreshLoanSnapshot } from '../shared/workspaceSync.ts';

test('workspace status waits for all server snapshots and reports pending writes', () => {
  const connected = { fromCache: false, pending: false };
  assert.equal(getWorkspaceSyncStatus([], 2), 'connecting');
  assert.equal(getWorkspaceSyncStatus([connected, { fromCache: true, pending: false }], 2), 'connecting');
  assert.equal(getWorkspaceSyncStatus([connected, { fromCache: true, pending: true }], 2), 'pending');
  assert.equal(getWorkspaceSyncStatus([connected, connected], 2), 'connected');
  assert.equal(getWorkspaceSyncStatus([connected, { fromCache: true, pending: false, error: true }], 2), 'error');
});

test('loan refresh waits for server confirmation, including metadata-only acknowledgements', () => {
  assert.equal(shouldRefreshLoanSnapshot({ fromCache: true, pending: false }, 1, false), false);
  assert.equal(shouldRefreshLoanSnapshot({ fromCache: false, pending: true }, 1, false), false);
  assert.equal(shouldRefreshLoanSnapshot({ fromCache: false, pending: false }, 0, true), true);
  assert.equal(shouldRefreshLoanSnapshot({ fromCache: false, pending: false }, 1, false), true);
  assert.equal(shouldRefreshLoanSnapshot({ fromCache: false, pending: false }, 0, false), false);
});
