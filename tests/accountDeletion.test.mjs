import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import express from 'express';

test('legacy deletion requires credentials, protects demo and isolates other accounts', async t => {
  const temp = mkdtempSync(join(tmpdir(), 'wallet-deletion-test-'));
  const previousDataDir = process.env.WALLET_DATA_DIR;
  process.env.WALLET_DATA_DIR = join(temp, 'data');
  const { loadDb, createSession, hashPassword } = await import('../server/store.ts');
  if (previousDataDir === undefined) delete process.env.WALLET_DATA_DIR;
  else process.env.WALLET_DATA_DIR = previousDataDir;
  const { registerApiRoutes } = await import('../server/routes.ts');
  const db = loadDb();
  const { hash, salt } = hashPassword('correct-password');
  db.users.push({ id: 'owner', authProvider: 'password', passwordHash: hash, passwordSalt: salt },
    { id: 'other', authProvider: 'password', passwordHash: hash, passwordSalt: salt },
    { id: 'demo', isDemo: true, authProvider: 'password', passwordHash: hash, passwordSalt: salt });
  db.accounts.push({ id: 'a1', userId: 'owner' }, { id: 'a2', userId: 'other' });
  const tokens = Object.fromEntries(['owner', 'other', 'demo'].map(id => [id, createSession(db, id)]));
  const app = express();
  app.use(express.json());
  registerApiRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    rmSync(temp, { recursive: true, maxRetries: 5, retryDelay: 100 });
  });
  await new Promise(resolve => server.once('listening', resolve));
  const remove = (id, body) => fetch('http://127.0.0.1:' + server.address().port + '/api/v1/users/me', {
    method: 'DELETE', headers: { authorization: 'Bearer ' + tokens[id], 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal((await remove('owner', {})).status, 401);
  assert.equal((await remove('owner', { password: 'wrong' })).status, 401);
  assert.equal((await remove('demo', { password: 'correct-password' })).status, 403);
  assert.equal((await remove('owner', { password: 'correct-password' })).status, 200);
  assert.deepEqual(db.accounts.map(a => a.userId), ['other']);
  assert.ok(db.users.some(u => u.id === 'other'));
  assert.equal((await remove('owner', { password: 'correct-password' })).status, 401);
});
