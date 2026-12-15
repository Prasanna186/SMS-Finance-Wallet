import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetTimeline, budgetTier, budgetPercent} from '../shared/monthlyBudget.ts';
import {evaluateBudgetLimitNotifications, checkUserBudgetCategories} from '../shared/financeEngine.ts';

const plan=(monthKey,carryOverUnused=true)=>({monthKey,carryOverUnused,userId:'a',totalLimitPaise:10000,categoryLimits:[]});
const expense=(date,amountPaise)=>({date,amountPaise,userId:'a',type:'EXPENSE'});

test('rollover crosses December, excludes transfers and responds to historical edits',()=>{
  const plans=[plan('2027-01'),plan('2026-12')];
  const tx=[expense('2026-12-10',7000),expense('2027-01-15',1000),
    {...expense('2027-01-15',8000),type:'TRANSFER'}];
  const summary=()=>budgetTimeline(plans,tx,'2027-01-16')[0];
  assert.equal(summary().limit,13000);
  assert.equal(summary().previousSpent,7000);
  assert.equal(summary().daily,750);
  tx[0].amountPaise=4000;
  assert.equal(summary().limit,16000);
  assert.equal(plans[0].totalLimitPaise,10000);
  plans[1].carryOverUnused=false;
  assert.equal(summary().incoming,0);
});

test('overspending never carries debt, gaps stop rollover, leap day counts',()=>{
  const plans=[plan('2027-12'),plan('2028-02')];
  const [feb,jan]=budgetTimeline(plans,[],'2028-02-28');
  assert.equal(jan.limit,10000);
  assert.equal(feb.incoming,0);
  assert.equal(feb.days,2);
  const [last]=budgetTimeline(plans,[expense('2028-02-20',10500)],'2028-02-29');
  assert.equal(last.days,1);
  assert.equal(last.daily,0);
  assert.equal(last.carry,0);
});

test('monthly and split category milestones fire once per tier and respect preferences',()=>{
  const monthKey='2027-01';
  const budget=plan(monthKey);
  budget.categoryLimits=[{categoryId:'food',limitPaise:5000}];
  const db={users:[{id:'a',preferences:{notifyBudgetAlerts:true}}],budgets:[budget],
    categories:[{id:'food',userId:'a',name:'Food'}],notifications:[],transactions:[]};
  const notify=()=>evaluateBudgetLimitNotifications(db,'a',{monthKey});
  for (const pct of [50,80,90,100]) {
    db.transactions=[{...expense('2027-01-02',pct*100),splits:[{categoryId:'food',amountPaise:pct*50},{categoryId:'other',amountPaise:pct*50}]},
      {...expense('2027-01-03',50000),userId:'b'}];
    const alerts=notify();
    assert.equal(alerts.length,2);
    assert.equal(checkUserBudgetCategories(db,'a',{monthKey})[0].utilizationPct,pct);
    db.notifications.push(...alerts);
    assert.deepEqual(notify(),[]);
  }
  db.notifications=[];
  db.users[0].preferences.notifyBudgetAlerts=false;
  assert.deepEqual(notify(),[]);
  assert.equal(budgetTier(budgetPercent(4999,10000)),0);
  assert.equal(budgetTier(budgetPercent(9999,10000)),90);
});
