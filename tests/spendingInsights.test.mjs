import test from 'node:test';
import assert from 'node:assert/strict';
import { spendingChanges } from '../shared/spendingInsights.ts';

const categories = [
  {id:'food',userId:'u',name:'Food',kind:'EXPENSE'},
  {id:'shop',userId:'u',name:'Shopping',kind:'EXPENSE'},
];
const expense = (id,date,amountPaise,categoryId='food',extra={}) =>
  ({id,date,amountPaise,categoryId,userId:'u',type:'EXPENSE',...extra});

test('compares matching days, handles splits and excludes other users and transfers', () => {
  const tx = [
    expense('oct','2026-10-05',100000), expense('nov','2026-11-05',100000),
    expense('late','2026-11-25',900000),
    expense('now','2026-12-10',200000,'food',{splits:[{categoryId:'food',amountPaise:150000},{categoryId:'shop',amountPaise:50000}]}),
    expense('other','2026-12-05',999999,'food',{userId:'other'}),
    expense('transfer','2026-12-05',999999,'food',{type:'TRANSFER'}),
    expense('future','2026-12-25',999999),
  ];
  const changes = spendingChanges(tx,categories,'u','2026-12-15');
  assert.equal(changes.length,2);
  assert.deepEqual(changes[0],{categoryId:'food',categoryName:'Food',currentPaise:150000,
    averagePaise:100000,changePct:50,comparisonMonths:2,transactionIds:['now']});
  assert.equal(changes[1].changePct,null);
});

test('requires history and suppresses small changes', () => {
  const tx = [expense('nov','2026-11-01',100000),expense('now','2026-12-01',120000)];
  assert.deepEqual(spendingChanges(tx,categories,'u','2026-12-15'),[]);
  assert.deepEqual(spendingChanges([...tx,expense('oct','2026-10-01',100000)],categories,'u','2026-12-15'),[]);
});

test('compares across year boundaries and clamps short months', () => {
  const tx = [expense('nov','2026-11-30',100000),expense('dec','2026-12-31',100000),expense('jan','2027-01-31',200000)];
  const result = spendingChanges(tx,categories,'u','2027-01-31');
  assert.equal(result[0].averagePaise,100000);
  assert.equal(result[0].changePct,100);
});
