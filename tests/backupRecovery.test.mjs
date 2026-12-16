import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import express from 'express';
import { sanitizeWorkspaceBackupBundle } from '../shared/financeEngine.ts';

const backup = () => ({
  schemaVersion: 2,
  exportedAt: '2026-12-15T10:00:00.000Z',
  user: { name: 'Test', email: 'test@example.com', preferences: {} },
  accounts: [{ id: 'acc1', name: 'Bank', type: 'BANK', openingBalancePaise: 10000 }],
  categories: [{ id: 'cat1', name: 'Food', kind: 'EXPENSE' }],
  transactions: [{ id: 'tx1', accountId: 'acc1', categoryId: 'cat1', type: 'EXPENSE', amountPaise: 500, date: '2026-12-01' }],
  recycled: [{ id: 'tx2', accountId: 'acc1', type: 'EXPENSE', amountPaise: 300, date: '2026-12-02' }],
  budgets: [], goals: [], recurringPayments: [],
  scenarios: [{ id: 'sc1', input: { name: 'Trip', scenarioType: 'VACATION' }, recommendedPurchaseDate: '2026-12-20', summaryPoints: [], trajectory: [] }],
});

test('backup validation preserves large histories and rejects incomplete or duplicate records', () => {
  const data = backup();
  data.transactions = Array.from({ length: 1601 }, (_, i) => ({ ...data.transactions[0], id: 'tx' + i }));
  data.recycled = [];
  const clean = sanitizeWorkspaceBackupBundle(data, 'owner');
  assert.equal(clean.transactions.length, 1601);
  assert.equal(clean.scenarios[0].userId, 'owner');
  assert.throws(() => sanitizeWorkspaceBackupBundle({ ...backup(), recycled: [backup().transactions[0]] }, 'owner'), /duplicate transaction/);
  assert.throws(() => sanitizeWorkspaceBackupBundle({ ...backup(), accounts: [] }, 'owner'), /missing from the file/);
  assert.throws(() => sanitizeWorkspaceBackupBundle({ ...backup(), goals: undefined }, 'owner'), /missing goals/);
  const old = backup();
  old.schemaVersion = 1;
  delete old.recycled;
  delete old.scenarios;
  assert.equal(sanitizeWorkspaceBackupBundle(old, 'owner').transactions.length, 1);
});

test('restore merges once, preserves recycle state and rebuilds only active ledgers', async t => {
  const cwd = process.cwd();
  const temp = mkdtempSync(join(tmpdir(), 'wallet-test-'));
  process.chdir(temp);
  const { loadDb, createSession } = await import('../server/store.ts');
  process.chdir(cwd);
  const { registerApiRoutes } = await import('../server/routes.ts');
  const db = loadDb();
  db.users.push({ id: 'owner', name: 'Test', email: 'test@example.com', preferences: { monthlyIncomeTargetPaise: 0 } });
  const token = createSession(db, 'owner');
  const app = express();
  app.use(express.json());
  registerApiRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); rmSync(temp, { recursive: true }); });
  await new Promise(resolve => server.once('listening', resolve));
  const call = () => fetch('http://127.0.0.1:' + server.address().port + '/api/v1/backup/restore', {
    method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(backup()),
  });
  const first = await call();
  assert.equal(first.status, 200);
  const result = await first.json();
  assert.equal(result.restoredRecycled, 1);
  assert.equal(result.restoredScenarios, 1);
  assert.equal(db.transactions.length, 1);
  assert.equal(db.recycled.length, 1);
  assert.equal(db.ledgerEntries.length, 1);
  assert.equal((await (await call()).json()).totalRestored, 0);
});
