import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';

import { join } from 'node:path';
import { tmpdir } from 'node:os';
import express from 'express';

test('transfer recycling isolates owners and restores both legs exactly once', async t => {
  const { buildLedgerForTransaction } = await import('../shared/financeEngine.ts');
  const cwd = process.cwd();
  const temp = mkdtempSync(join(tmpdir(), 'wallet-test-'));
  t.after(() => { process.chdir(cwd); rmSync(temp, { recursive: true }); });
  process.chdir(temp);
  const { loadDb, createSession } = await import('../server/store.ts');
  process.chdir(cwd);
  const { registerApiRoutes } = await import('../server/routes.ts');
  const db = loadDb();
  db.users.push({ id: 'one' }, { id: 'two' });
  const owner = createSession(db, 'one');
  const other = createSession(db, 'two');
  db.accounts.push(...['a', 'b'].map(id => ({ id, userId: 'one' })));
  const tx = { id: 'x', userId: 'one', type: 'TRANSFER', accountId: 'a', toAccountId: 'b', amountPaise: 321 };
  db.transactions.push(tx);
  db.ledgerEntries.push(...buildLedgerForTransaction(tx));
  const app = express();
  app.use(express.json());
  registerApiRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise(resolve => server.once('listening', resolve));
  const call = (path, method, action, token = owner) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/v1/' + path, {
      method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: action && JSON.stringify({ action }),
    });
  assert.equal((await call('transactions/x', 'DELETE')).status, 200);
  assert.equal(db.ledgerEntries.length, 0);
  assert.deepEqual(await (await call('recycled', 'GET')).json(), [tx]);
  assert.deepEqual(await (await call('recycled', 'GET', undefined, other)).json(), []);
  assert.equal((await call('recycled/x', 'POST', 'purge', other)).status, 404);
  assert.equal((await call('recycled/x', 'POST', 'restore')).status, 200);
  assert.equal((await call('recycled/x', 'POST', 'restore')).status, 404);
  assert.deepEqual(db.ledgerEntries.map(l => l.creditPaise - l.debitPaise), [-321, 321]);
  await call('transactions/x', 'DELETE');
  assert.equal((await call('recycled/x', 'POST', 'purge')).status, 200);
  assert.equal(db.recycled.length, 0);
  assert.equal(db.transactions.length, 0);
});
