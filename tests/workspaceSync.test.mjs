import test from 'node:test';
import assert from 'node:assert/strict';
import { getWorkspaceSyncStatus } from '../shared/workspaceSync.ts';

test('workspace status waits for all server snapshots and reports pending writes', () => {
  const connected = { fromCache: false, pending: false };
  assert.equal(getWorkspaceSyncStatus([], 2), 'connecting');
  assert.equal(getWorkspaceSyncStatus([connected, { fromCache: true, pending: false }], 2), 'connecting');
  assert.equal(getWorkspaceSyncStatus([connected, { fromCache: true, pending: true }], 2), 'pending');
  assert.equal(getWorkspaceSyncStatus([connected, connected], 2), 'connected');
  assert.equal(getWorkspaceSyncStatus([connected, { fromCache: true, pending: false, error: true }], 2), 'error');
});
