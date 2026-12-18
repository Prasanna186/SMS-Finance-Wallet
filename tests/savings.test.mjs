import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import express from 'express';
import {goalPlan,goalError,recordSavings,homeOutflowBreakdown,GOAL_FUNDING_CATEGORY,linkLegacyGoalFunding} from '../shared/savings.ts';
import {walletDate} from '../shared/financeEngine.ts';

test('home chart includes in-range goal debits separately from expenses', () => {
  const dashboard = {startDate:'2026-12-01',endDate:'2026-12-31',periodExpensePaise:6000,
    spendingByCategory:[{categoryId:'food',categoryName:'Food',color:'#123456',amountPaise:6000,sharePct:100}]};
  const result = homeOutflowBreakdown(dashboard, [
    {type:'GOAL_FUNDING',date:'2026-12-15',amountPaise:4000},
    {type:'GOAL_FUNDING',date:'2026-11-15',amountPaise:5000},
    {type:'INCOME',date:'2026-12-15',amountPaise:9000},
  ]);
  assert.equal(result.total,10000);
  assert.equal(result.funding,4000);
  assert.equal(result.items.find(c=>c.categoryId===GOAL_FUNDING_CATEGORY).sharePct,40);
  assert.equal(result.items.find(c=>c.categoryId==='food').sharePct,60);
  assert.equal(dashboard.periodExpensePaise,6000);
});

test('goal pace uses remaining calendar months and never rounds an unfinished goal to 100%',()=>{
  const plan=goalPlan(10000,1001,'2028-02-29','2027-12-31');
  assert.equal(plan.months,3);
  assert.equal(plan.monthly,3000);
  assert.equal(plan.days,60);
  assert.equal(goalPlan(10000,9999,'2028-02-29','2028-03-01').pct,99);
  assert.ok(goalError('Trip',100,0,'2027-02-29','2027-01-01'));
  assert.ok(goalError('Trip',100,101,'2027-02-28','2027-01-01'));
  assert.ok(goalError('Trip',100,10,'2026-02-28','2027-01-01'));
});

test('a full goal history is preserved',()=>{
  const goal={id:'g',targetAmountPaise:500,savedAmountPaise:200,contributions:Array(200).fill({amountPaise:1})};
  assert.throws(()=>recordSavings(goal,{goalId:'g',amountPaise:1}),/200/);
  assert.equal(goal.savedAmountPaise,200);
});

test('linking an older contribution preserves goal savings and prevents a second debit',()=>{
  const goal={id:'g',savedAmountPaise:5000,contributions:[{id:'c',goalId:'g',accountId:'',amountPaise:5000,date:'2026-12-18',note:''}]};
  const linked=linkLegacyGoalFunding(goal,'c','bank','tx_goal_c');
  assert.equal(linked.goal.savedAmountPaise,5000);
  assert.equal(linked.entry.accountId,'bank');
  assert.equal(linked.entry.transactionId,'tx_goal_c');
  assert.throws(()=>linkLegacyGoalFunding(linked.goal,'c','bank','another'),/Unlinked/);
});

test('goals isolate users and preserve amounts, dates, notes and ledger balances',async t=>{
  const cwd=process.cwd();
  const dir=mkdtempSync(join(tmpdir(),'wallet-test-'));
  t.after(()=>{process.chdir(cwd);rmSync(dir,{recursive:true});});
  process.chdir(dir);
  const {loadDb,createSession}=await import('../server/store.ts');
  process.chdir(cwd);
  const {registerApiRoutes}=await import('../server/routes.ts');
  const db=loadDb();
  db.users.push({id:'one'},{id:'two'});
  const owner=createSession(db,'one'), other=createSession(db,'two');
  db.accounts.push({id:'a',userId:'one',type:'SAVINGS'},{id:'b',userId:'two'});
  const app=express();
  app.use(express.json());
  registerApiRoutes(app);
  const server=app.listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await new Promise(resolve=>server.once('listening',resolve));
  const call=(path,body,token=owner)=>fetch('http://127.0.0.1:'+server.address().port+'/api/v1/goals'+path,{
    method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/json'},
    body:JSON.stringify(body)
  });
  const plan={name:'Trip',targetAmountInr:100,savedAmountInr:10,targetDate:walletDate()};
  const {goal}=await (await call('',plan)).json();
  const path='/'+goal.id+'/contribute';
  const add={amountInr:89.99,note:'Payday',accountId:'a'};
  assert.equal((await call(path,add,other)).status,404);
  assert.equal((await call(path,{...add,accountId:'b'})).status,400);
  assert.equal((await call(path,add)).status,200);
  assert.equal((await call(path,add)).status,400);
  assert.equal((await call(path,{...add,amountInr:0.01})).status,200);
  const [saved]=(await (await call('')).json()).goals;
  assert.equal(saved.savedAmountPaise,10000);
  assert.equal(saved.contributions[1].note,'Payday');
  assert.equal(saved.contributions[1].date,walletDate());
  assert.equal(db.notifications.length,1);
  assert.equal(db.ledgerEntries.length,2);
  assert.equal(db.transactions.length,2);
  assert.equal(db.ledgerEntries.reduce((sum, entry) => sum + entry.debitPaise, 0), 9000);
  assert.ok(db.ledgerEntries.every(entry => entry.accountId === 'a' && entry.creditPaise === 0 && entry.entryKind === 'GOAL_FUNDING'));
  assert.ok(db.transactions.every(tx => tx.type === 'GOAL_FUNDING'));
  assert.deepEqual((await (await call('',undefined,other)).json()).goals,[]);
  const base = 'http://127.0.0.1:' + server.address().port + '/api/v1/goals/' + goal.id;
  const headers = {authorization:'Bearer '+owner,'content-type':'application/json'};
  const patch = body => fetch(base,{method:'PATCH',headers,body:JSON.stringify(body)});
  assert.equal((await patch({...plan,goalType:'VACATION',targetAmountInr:99})).status,400);
  const edited = await patch({...plan,name:'Holiday',goalType:'VACATION',targetAmountInr:120});
  assert.equal(edited.status,200);
  const updated = (await edited.json()).goal;
  assert.equal(updated.savedAmountPaise,10000);
  assert.equal(updated.targetAmountPaise,12000);
  assert.equal((await fetch(base,{method:'DELETE',headers})).status,409);
  const undo = await fetch(base+'/contributions/'+updated.contributions[0].id,{method:'DELETE',headers});
  assert.equal(undo.status,200);
  assert.equal((await undo.json()).goal.savedAmountPaise,9999);
  assert.equal(db.ledgerEntries.length,1);
  assert.equal(db.transactions.length,1);
  const legacyGoal = db.goals.find(g=>g.id===goal.id);
  legacyGoal.contributions.push({id:'old',goalId:goal.id,accountId:'a',amountPaise:100,date:walletDate(),note:'Earlier'});
  legacyGoal.savedAmountPaise += 100;
  const link = () => fetch(base+'/contributions/old/debit',{method:'POST',headers,body:JSON.stringify({accountId:'a'})});
  assert.equal((await link()).status,200);
  assert.equal(legacyGoal.savedAmountPaise,10099);
  assert.equal((await link()).status,400);
  assert.equal(db.ledgerEntries.length,2);
  assert.equal(db.transactions.length,2);
});
