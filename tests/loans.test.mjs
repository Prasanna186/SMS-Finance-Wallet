import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import express from 'express';
import {
  estimateLoanSchedule, estimatedPayoffDate, suggestedEmi, validateLoanDetails,
  recordLoanInstallment, undoLoanInstallment, validateLoanBackup,
} from '../shared/loans.ts';

const loan = {
  id: 'loan1', userId: 'owner', name: 'Home loan', principalPaise: 12000000,
  outstandingPaise: 12000000, annualRatePct: 12, emiPaise: 1200000,
  tenureMonths: 12, nextDueDate: '2028-01-31', payments: [], createdAt: '2028-01-01T00:00:00Z',
};

test('estimates reducing-balance and zero-interest schedules with a final partial installment', () => {
  const zero = estimateLoanSchedule(10500, 0, 4000);
  assert.equal(zero.monthsRemaining, 3);
  assert.equal(zero.rows[2].paymentPaise, 2500);
  assert.equal(zero.interestTotalPaise, 0);
  const emi = suggestedEmi(12000000, 12, 12);
  const schedule = estimateLoanSchedule(12000000, 12, emi);
  assert.equal(schedule.monthsRemaining, 12);
  assert.equal(schedule.rows.at(-1).balancePaise, 0);
  assert.ok(schedule.interestTotalPaise > 0);
  assert.equal(estimateLoanSchedule(100000, 12, 1000).monthsRemaining, null);
  assert.equal(estimatedPayoffDate('2028-01-31', 3), '2028-03-29');
  assert.equal(estimatedPayoffDate('2028-01-31', 0), null);
});

test('records and reverses an installment without modifying wallet transactions', () => {
  const updated = recordLoanInstallment(loan, 1200000, '2028-01-30', 'p1');
  assert.equal(updated.payments[0].interestPaise, 120000);
  assert.equal(updated.outstandingPaise, 10920000);
  assert.equal(updated.nextDueDate, '2028-02-29');
  assert.deepEqual(undoLoanInstallment(updated), loan);
  assert.throws(() => recordLoanInstallment(loan, 100000, '2028-01-30', 'p2'));
  assert.throws(() => recordLoanInstallment(loan, 99999999, '2028-01-30', 'p2'));
});

test('validates loan details and preserves payment history in backups', () => {
  assert.throws(() => validateLoanDetails({ ...loan, outstandingPaise: 13000000 }));
  assert.throws(() => validateLoanDetails({ ...loan, nextDueDate: '2028-02-30' }));
  const paid = recordLoanInstallment(loan, 1200000, '2028-01-30', 'p1');
  const restored = validateLoanBackup([paid], 'newOwner')[0];
  assert.equal(restored.userId, 'newOwner');
  assert.deepEqual(restored.payments, paid.payments);
  assert.throws(() => validateLoanBackup([paid, paid], 'newOwner'));
});

test('loan API isolates owners and includes loans in backup recovery', async t => {
  const cwd = process.cwd();
  const temp = mkdtempSync(join(tmpdir(), 'wallet-test-'));
  process.chdir(temp);
  const { loadDb, createSession } = await import('../server/store.ts');
  process.chdir(cwd);
  const { registerApiRoutes } = await import('../server/routes.ts');
  const db = loadDb();
  db.users.push({ id: 'owner' }, { id: 'other' });
  const owner = createSession(db, 'owner');
  const other = createSession(db, 'other');
  const app = express();
  app.use(express.json());
  registerApiRoutes(app);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); rmSync(temp, { recursive: true }); });
  await new Promise(resolve => server.once('listening', resolve));
  const call = (path, method, body, token = owner) => fetch('http://127.0.0.1:' + server.address().port + '/api/v1/' + path, {
    method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const created = await call('loans', 'POST', loan);
  assert.equal(created.status, 201);
  const record = await created.json();
  assert.deepEqual(await (await call('loans', 'GET', null, other)).json(), []);
  assert.equal((await call('loans/' + record.id, 'PATCH', { action: 'undo' }, other)).status, 404);
  const paid = await call('loans/' + record.id, 'PATCH', { action: 'pay', data: { amountPaise: 1200000, date: '2028-01-30' } });
  assert.equal((await paid.json()).payments.length, 1);
  const backup = await (await call('backup/export', 'GET')).json();
  assert.equal(backup.loans.length, 1);
  assert.equal((await call('loans/' + record.id, 'DELETE')).status, 200);
  const restored = await (await call('backup/restore', 'POST', backup)).json();
  assert.equal(restored.restoredLoans, 1);
});
